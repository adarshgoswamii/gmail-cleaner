"""Serve synthetic Gmail responses for the optional browser regression."""
import os

from app import PrivateRequestLog, create_app
from test_live import FakeGmail
from werkzeug.serving import run_simple


class BrowserProvider(FakeGmail):
    def messages(self, token, view):
        super().messages(token, view)
        return [{"id": "123abc", "sender": "Atlas Billing", "subject": "Sample invoice", "unread": True}]


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "3108"))
    application = create_app({
        "SECRET_KEY": "mock-only-" * 5,
        "GMAIL_CLIENT_ID": "mock-client",
        "GMAIL_CLIENT_SECRET": "mock-secret",
        "GMAIL_REDIRECT_URI": f"http://127.0.0.1:{port}/oauth/callback",
        "GMAIL_ALLOW_TRASH": True,
    }, provider=BrowserProvider())
    run_simple("127.0.0.1", port, application, request_handler=PrivateRequestLog)
