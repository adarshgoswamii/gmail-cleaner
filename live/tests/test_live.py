from unittest import TestCase
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit
from hashlib import sha256
from base64 import urlsafe_b64encode

from app import create_app
from google_gmail import GoogleGmail, GmailError, READ_SCOPE, WRITE_SCOPE


class FakeGmail:
    def __init__(self):
        self.actions = []
        self.exchanges = []
        self.changes_fail = set()

    def consent_url(self, state, challenge):
        return f"https://accounts.google.com/consent?state={state}&challenge={challenge}"

    def exchange(self, code, verifier):
        self.exchanges.append((code, verifier))
        return "server-side-test-token", 600

    def messages(self, token, view):
        if token != "server-side-test-token":
            raise AssertionError("Missing server-side token")
        return [
            {"id": "123abc", "sender": "Synthetic", "subject": "<script>example</script>", "unread": True},
            {"id": "other", "sender": "Synthetic", "subject": "Another message", "unread": False},
        ]

    def change_trash(self, token, message_id, move):
        if token != "server-side-test-token":
            raise AssertionError("Missing server-side token")
        self.actions.append((message_id, move))
        if message_id in self.changes_fail:
            raise GmailError("Mocked delivery failure")


class LiveTests(TestCase):
    def setUp(self):
        self.provider = FakeGmail()
        self.config = {
            "TESTING": True,
            "SECRET_KEY": "mock-only-" * 5,
            "GMAIL_CLIENT_ID": "mock-client",
            "GMAIL_CLIENT_SECRET": "mock-secret",
            "GMAIL_REDIRECT_URI": "http://localhost:3008/oauth/callback",
            "GMAIL_ALLOW_TRASH": True,
        }
        self.client = create_app(self.config, provider=self.provider).test_client()

    def csrf(self):
        self.client.get("/")
        with self.client.session_transaction() as cookie:
            return cookie["csrf"]

    def launch(self):
        response = self.client.post("/connect", data={"csrf": self.csrf()})
        self.assertEqual(response.status_code, 303)
        query = parse_qs(urlsplit(response.location).query)
        return query["state"][0], query["challenge"][0]

    def connect(self):
        state, challenge = self.launch()
        callback = self.client.get("/oauth/callback", query_string={"state": state, "code": "mock-code"})
        self.assertEqual(callback.status_code, 303)
        self.assertNotIn("server-side-test-token", str(callback.headers))
        cookie = self.client.get_cookie("session")
        self.assertTrue(cookie.http_only)
        self.assertEqual(cookie.same_site, "Lax")
        expected = urlsafe_b64encode(sha256(self.provider.exchanges[-1][1].encode()).digest()).decode().rstrip("=")
        self.assertEqual(challenge, expected)
        return state

    def confirm(self, view, ids):
        csrf = self.csrf()
        self.client.get("/", query_string={"view": view})
        response = self.client.post("/trash/confirm", data={"csrf": csrf, "view": view, "message": ids})
        self.assertEqual(response.status_code, 200)
        return response.get_data(as_text=True).split('name="confirmation" value="', 1)[1].split('"', 1)[0]

    def test_oauth_requires_csrf_and_correct_state(self):
        self.assertEqual(self.client.post("/connect").status_code, 403)
        self.assertEqual(self.client.post("/connect", data={"csrf": "é"}).status_code, 403)
        state, _ = self.launch()
        invalid = self.client.get("/oauth/callback", query_string={"state": state + "x", "code": "mock-code"})
        self.assertEqual(invalid.status_code, 400)
        self.assertEqual(self.provider.exchanges, [])

    def test_callback_is_single_use_and_mail_headers_are_escaped(self):
        state = self.connect()
        replay = self.client.get("/oauth/callback", query_string={"state": state, "code": "mock-code"})
        self.assertEqual(replay.status_code, 400)
        self.assertEqual(len(self.provider.exchanges), 1)
        page = self.client.get("/")
        self.assertEqual(page.headers["Cache-Control"], "no-store")
        self.assertIn(b"&lt;script&gt;example", page.data)
        self.assertNotIn(b"server-side-test-token", page.data)

    def test_trash_uses_one_time_confirmation_and_partial_outcome(self):
        self.connect()
        self.provider.changes_fail = {"other"}
        nonce = self.confirm("inbox", ["123abc", "other", "123abc"])
        self.assertEqual(self.provider.actions, [])
        response = self.client.post("/trash/apply", data={"csrf": self.csrf(), "confirmation": nonce}, follow_redirects=True)
        self.assertIn(b"1 of 2 messages updated.", response.data)
        self.assertEqual(self.provider.actions, [("123abc", True), ("other", True)])
        replay = self.client.post("/trash/apply", data={"csrf": self.csrf(), "confirmation": nonce})
        self.assertEqual(replay.status_code, 409)

    def test_cancel_restore_and_disconnect(self):
        self.connect()
        cancelled = self.confirm("trash", ["123abc"])
        self.client.post("/trash/apply", data={"csrf": self.csrf(), "confirmation": cancelled, "cancel": "yes"})
        self.assertEqual(self.provider.actions, [])
        nonce = self.confirm("trash", ["123abc"])
        self.client.post("/trash/apply", data={"csrf": self.csrf(), "confirmation": nonce})
        self.assertEqual(self.provider.actions, [("123abc", False)])
        self.client.post("/disconnect", data={"csrf": self.csrf()})
        self.assertEqual(self.client.post("/trash/confirm", data={"csrf": self.csrf(), "mode": "trash"}).status_code, 403)

    def test_confirmation_rejects_messages_outside_the_displayed_mailbox(self):
        self.connect()
        response = self.client.post("/trash/confirm", data={
            "csrf": self.csrf(), "view": "inbox", "message": "unlisted",
        })
        self.assertEqual(response.status_code, 409)
        self.assertIn(b"selection no longer matches the displayed mailbox", response.data)
        self.assertEqual(self.provider.actions, [])

    def test_read_only_blocks_mutations_and_uses_lower_scope(self):
        self.client = create_app({**self.config, "GMAIL_ALLOW_TRASH": False}, provider=self.provider).test_client()
        self.connect()
        self.assertEqual(self.client.post("/trash/confirm", data={"csrf": self.csrf(), "mode": "trash"}).status_code, 403)
        callback = self.config["GMAIL_REDIRECT_URI"]
        for enabled, scope in [(False, READ_SCOPE), (True, WRITE_SCOPE)]:
            provider = GoogleGmail("mock-client", "mock-secret", callback, enabled)
            query = parse_qs(urlsplit(provider.consent_url("state", "challenge")).query)
            self.assertEqual(query["scope"], [scope])
            self.assertEqual(query["code_challenge_method"], ["S256"])
            self.assertEqual(query["access_type"], ["online"])

    def test_provider_limits_data_to_metadata(self):
        gmail = GoogleGmail("mock-client", "mock-secret", self.config["GMAIL_REDIRECT_URI"], False)
        with patch.object(gmail, "_request", side_effect=[
            {"messages": [{"id": "abc123"}]},
            {"payload": {"headers": [{"name": "Subject", "value": "Sample"}]}, "labelIds": ["UNREAD"]},
        ]) as request:
            self.assertEqual(gmail.messages("mock", "unread")[0]["subject"], "Sample")
            self.assertEqual(request.call_args.kwargs["params"]["format"], "metadata")
            self.assertEqual(request.call_args_list[0].kwargs["params"]["labelIds"], ["INBOX", "UNREAD"])
        with self.assertRaises(GmailError):
            gmail.change_trash("mock", "abc123", True)
