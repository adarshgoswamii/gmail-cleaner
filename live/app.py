"""Separate Flask application for an explicitly connected Gmail account."""
from base64 import urlsafe_b64encode
from dataclasses import dataclass, field
import hashlib
import os
from secrets import compare_digest, token_urlsafe
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from flask import Flask, abort, flash, get_flashed_messages, redirect, render_template, request, session, url_for
from werkzeug.serving import WSGIRequestHandler, run_simple

from google_gmail import GmailError, GoogleGmail, MESSAGE_ID


@dataclass
class Account:
    token: str = field(repr=False)
    mailboxes: dict[str, dict[str, str]] = field(default_factory=dict, repr=False)
    confirmation: tuple | None = None


class ExpiringStore:
    """Bounded in-memory store for short-lived OAuth and account sessions."""

    def __init__(self):
        self._values = {}
        self._lock = Lock()

    def put(self, value, seconds):
        with self._lock:
            now = monotonic()
            self._values = {key: entry for key, entry in self._values.items() if entry[0] > now}
            if len(self._values) >= 64:
                raise GmailError("Too many sessions. Try again when a session expires.")
            key = token_urlsafe(32)
            self._values[key] = (now + seconds, value)
            return key

    def get(self, key, *, consume=False):
        with self._lock:
            entry = self._values.pop(key, None) if consume else self._values.get(key)
            if entry and entry[0] > monotonic():
                return entry[1]
            self._values.pop(key, None)
            return None


def create_app(config=None, provider=None):
    app = Flask(__name__)
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("GMAIL_SESSION_SECRET"),
        GMAIL_CLIENT_ID=os.environ.get("GMAIL_CLIENT_ID"),
        GMAIL_CLIENT_SECRET=os.environ.get("GMAIL_CLIENT_SECRET"),
        GMAIL_REDIRECT_URI=os.environ.get("GMAIL_REDIRECT_URI", "http://localhost:3008/oauth/callback"),
        GMAIL_ALLOW_TRASH=os.environ.get("GMAIL_ALLOW_TRASH", "0") == "1",
        MAX_CONTENT_LENGTH=4096,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
    )
    if config:
        app.config.update(config)
    if not all(app.config[name] for name in ("SECRET_KEY", "GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET")):
        raise RuntimeError("Configure GMAIL_SESSION_SECRET, GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET.")
    if len(app.config["SECRET_KEY"]) < 32:
        raise RuntimeError("Use a random GMAIL_SESSION_SECRET at least 32 characters long.")
    callback = urlsplit(app.config["GMAIL_REDIRECT_URI"])
    if (not callback.hostname or callback.path != "/oauth/callback" or callback.username or callback.password
            or callback.query or callback.fragment or (callback.scheme != "https" and
            not (callback.scheme == "http" and callback.hostname in ("localhost", "127.0.0.1")))):
        raise RuntimeError("Register an HTTPS callback or use an HTTP loopback callback for local development.")
    app.config.update(TRUSTED_HOSTS=[callback.hostname], SESSION_COOKIE_SECURE=callback.scheme == "https")
    allow_trash = app.config["GMAIL_ALLOW_TRASH"]
    gmail = provider or GoogleGmail(app.config["GMAIL_CLIENT_ID"], app.config["GMAIL_CLIENT_SECRET"],
                                   app.config["GMAIL_REDIRECT_URI"], allow_trash)
    pending = ExpiringStore()
    accounts = ExpiringStore()
    confirmation_lock = Lock()
    mailboxes = {"inbox": "Inbox", "unread": "Unread", "trash": "Trash"}

    def csrf():
        if "csrf" not in session:
            session["csrf"] = token_urlsafe(32)
        return session["csrf"]

    def require_csrf():
        value = request.form.get("csrf")
        if not value or not compare_digest(value.encode(), session.get("csrf", "").encode()):
            abort(403)

    def account():
        return accounts.get(session.get("account"))

    def show_error(text, status=502):
        return render_template("live.html", error=text, csrf=csrf(), connected=bool(account()),
                               allow_trash=allow_trash, mailboxes=mailboxes, view="inbox"), status

    @app.after_request
    def private_headers(response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; style-src 'self'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'; base-uri 'none'"
        )
        return response

    @app.get("/")
    def inbox():
        connected = account()
        view = request.args.get("view", "inbox")
        if view not in mailboxes:
            abort(404)
        messages = []
        if connected:
            if allow_trash:
                with confirmation_lock:
                    connected.mailboxes.pop(view, None)
            try:
                messages = gmail.messages(connected.token, view)
            except GmailError as error:
                return show_error(str(error))
            if allow_trash:
                with confirmation_lock:
                    connected.mailboxes[view] = {message["id"]: message["subject"] for message in messages}
        return render_template("live.html", csrf=csrf(), connected=bool(connected), allow_trash=allow_trash,
                               mailboxes=mailboxes, view=view, messages=messages, notices=get_flashed_messages())

    @app.post("/connect")
    def connect():
        require_csrf()
        old = session.pop("oauth", None)
        pending.get(old, consume=True)
        state = token_urlsafe(32)
        verifier = token_urlsafe(48)
        challenge = urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
        try:
            session["oauth"] = pending.put((state, verifier), 600)
        except GmailError as error:
            return show_error(str(error), 429)
        return redirect(gmail.consent_url(state, challenge), code=303)

    @app.get("/oauth/callback")
    def oauth_callback():
        challenge = pending.get(session.pop("oauth", None), consume=True)
        state = request.args.get("state", "")
        if not challenge or not compare_digest(challenge[0].encode(), state.encode()):
            return show_error("The connection request expired or did not match. Start again.", 400)
        code = request.args.get("code")
        if not code or len(code) > 2048 or request.args.get("error"):
            return show_error("Google did not complete consent. Start again when ready.", 400)
        try:
            token, seconds = gmail.exchange(code, challenge[1])
            new_account = accounts.put(Account(token), seconds)
        except GmailError as error:
            return show_error(str(error))
        accounts.get(session.get("account"), consume=True)
        session.clear()
        session["account"] = new_account
        return redirect(url_for("inbox"), code=303)

    @app.post("/disconnect")
    def disconnect():
        require_csrf()
        accounts.get(session.get("account"), consume=True)
        pending.get(session.get("oauth"), consume=True)
        session.clear()
        return redirect(url_for("inbox"), code=303)

    @app.post("/trash/confirm")
    def confirm():
        require_csrf()
        connected = account()
        if not allow_trash or not connected:
            abort(403)
        view = request.form.get("view")
        ids = tuple(dict.fromkeys(request.form.getlist("message")))
        if view not in mailboxes or not 1 <= len(ids) <= 10 or not all(MESSAGE_ID.fullmatch(id) for id in ids):
            abort(400)
        nonce = token_urlsafe(32)
        with confirmation_lock:
            displayed = connected.mailboxes.get(view, {})
            if not all(id in displayed for id in ids):
                return show_error("The selection no longer matches the displayed mailbox. Reopen the mailbox and try again.", 409)
            subjects = [displayed[id] for id in ids]
            connected.confirmation = (nonce, view, ids, monotonic() + 300)
        return render_template("live.html", connected=True, csrf=csrf(), allow_trash=True,
                               mailboxes=mailboxes, view=view, confirmation=nonce, subjects=subjects)

    @app.post("/trash/apply")
    def apply_trash():
        require_csrf()
        connected = account()
        if not allow_trash or not connected:
            abort(403)
        nonce = request.form.get("confirmation", "")
        with confirmation_lock:
            intent = connected.confirmation
            if not intent or intent[3] < monotonic() or not compare_digest(intent[0].encode(), nonce.encode()):
                abort(409)
            connected.confirmation = None
        _, view, ids, _ = intent
        if request.form.get("cancel") == "yes":
            return redirect(url_for("inbox", view=view), code=303)
        success = 0
        for id in ids:
            try:
                gmail.change_trash(connected.token, id, view != "trash")
                success += 1
            except GmailError:
                continue
        flash(f"{success} of {len(ids)} messages updated.")
        return redirect(url_for("inbox", view=view), code=303)

    return app


class PrivateRequestLog(WSGIRequestHandler):
    def log_request(self, code="-", size="-"):
        self.log("info", "%s request returned %s", self.command, code)


if __name__ == "__main__":
    app = create_app()
    callback = urlsplit(app.config["GMAIL_REDIRECT_URI"])
    if callback.scheme != "http" or callback.hostname not in ("localhost", "127.0.0.1"):
        raise SystemExit("The development runner supports an HTTP loopback callback only.")
    run_simple("127.0.0.1", callback.port or 3008, app, request_handler=PrivateRequestLog)
