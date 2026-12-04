"""Fixed-origin OAuth token exchange and Gmail metadata requests."""
import re
from urllib.parse import urlencode

import requests

AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
MESSAGES_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
READ_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
WRITE_SCOPE = "https://www.googleapis.com/auth/gmail.modify"
MESSAGE_ID = re.compile(r"[a-zA-Z0-9_-]{1,100}\Z")


class GmailError(Exception):
    """Safe integration failure with no provider credentials or payload."""


class GoogleGmail:
    def __init__(self, client_id, client_secret, redirect_uri, allow_trash):
        self.client_id = client_id
        self.client_secret = client_secret
        self.redirect_uri = redirect_uri
        self.scope = WRITE_SCOPE if allow_trash else READ_SCOPE

    def consent_url(self, state, challenge):
        query = urlencode({
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": self.scope,
            "state": state,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "access_type": "online",
        })
        return f"{AUTH_URL}?{query}"

    def exchange(self, code, verifier):
        data = self._request("POST", TOKEN_URL, data={
            "client_id": self.client_id,
            "client_secret": self.client_secret,
            "redirect_uri": self.redirect_uri,
            "grant_type": "authorization_code",
            "code": code,
            "code_verifier": verifier,
        })
        token = data.get("access_token")
        expires = data.get("expires_in")
        consented = data.get("scope", "")
        if (not isinstance(token, str) or not token or type(expires) is not int or expires <= 0
                or not isinstance(consented, str) or self.scope not in consented.split()
                or str(data.get("token_type", "")).lower() != "bearer"):
            raise GmailError("Google did not grant the requested access.")
        return token, min(expires, 3600)

    def messages(self, token, view):
        payload = self._request("GET", MESSAGES_URL, token=token, params={
            "labelIds": {"inbox": ["INBOX"], "unread": ["INBOX", "UNREAD"], "trash": ["TRASH"]}[view],
            "includeSpamTrash": view == "trash",
            "maxResults": 10,
        })
        result = []
        for entry in payload.get("messages", [])[:10]:
            message_id = entry.get("id")
            if not isinstance(message_id, str) or not MESSAGE_ID.fullmatch(message_id):
                continue
            message = self._request("GET", f"{MESSAGES_URL}/{message_id}", token=token, params={
                "format": "metadata", "metadataHeaders": ["From", "Subject"],
            })
            headers = {
                header["name"].lower(): header["value"]
                for header in message.get("payload", {}).get("headers", [])
            }
            result.append({
                "id": message_id,
                "sender": headers.get("from", "(Unknown sender)"),
                "subject": headers.get("subject", "(No subject)"),
                "unread": "UNREAD" in message.get("labelIds", []),
            })
        return result

    def change_trash(self, token, message_id, move):
        if self.scope != WRITE_SCOPE or not MESSAGE_ID.fullmatch(message_id):
            raise GmailError("This session cannot change that message.")
        self._request("POST", f"{MESSAGES_URL}/{message_id}/{'trash' if move else 'untrash'}",
                      token=token, empty_ok=True)

    @staticmethod
    def _request(method, url, *, token=None, empty_ok=False, **kwargs):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        try:
            with requests.request(method, url, headers=headers, timeout=(4, 8),
                                  allow_redirects=False, **kwargs) as response:
                if not 200 <= response.status_code < 300:
                    raise GmailError("Google could not complete this request. Reconnect if your session expired.")
                if empty_ok:
                    return {}
                data = response.json()
                if not isinstance(data, dict):
                    raise GmailError("Google returned an unexpected response.")
                return data
        except (requests.RequestException, ValueError):
            raise GmailError("Could not reach Google or read its response.") from None
