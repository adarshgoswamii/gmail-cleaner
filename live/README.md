# Inbox Cleaner · Live Gmail connector

This separate Flask app lists up to ten Gmail messages per Inbox, Unread, or Trash view. It requests sender and subject metadata and does not fetch message bodies. The default session uses Google OAuth with read-only Gmail access. Setting `GMAIL_ALLOW_TRASH=1` before startup requests the Gmail modify scope and enables confirmed reversible changes. No permanent deletion route is provided.

## Configure a local test client

Create or select an authorized Google OAuth web application. Register `http://localhost:3008/oauth/callback` and add your own account as an allowed test user when required by the Google project. Check Google's verification requirements before distributing an app that requests restricted Gmail scopes.

Set the variables shown in `.env.example` in your shell or a secure environment settings panel. Use an independent random session secret of at least 32 characters. The example file documents names and settings. Flask reads the process environment. The live service needs HTTPS access to `oauth2.googleapis.com` and `gmail.googleapis.com`, and the test user's browser needs to reach Google's consent page.

From `live/`, use Python 3.12 and uv.

```sh
UV_CACHE_DIR="$PWD/.uv-cache" uv sync --locked
UV_CACHE_DIR="$PWD/.uv-cache" uv run --locked python app.py
```

Open `http://localhost:3008/`. Use only an explicitly authorized test account. Start with read-only access. After verifying consent and listing, test Trash and restore on messages intended for that purpose if you have enabled modify scope.

## Security and session behavior

- OAuth uses state verification and PKCE. Pending handoffs and bearer tokens live in bounded, short-lived server memory. The signed browser cookie contains opaque session handles and a form CSRF token.
- Sessions end on expiry, restart, or local disconnect. The connector requests online access and does not retain refresh tokens. Use Google account settings to revoke the grant itself.
- Mutations are POST-only and require a one-time confirmation. The confirmation lists the selected subjects and accepts only messages from the displayed mailbox. Confirmation expires after five minutes. Results report successful actions even when Google rejects some of the batch.
- Responses use no-store caching. The development server binds to loopback and omits URL query strings from access logs. Use HTTPS with secure cookies and a production server before considering external hosting. The current in-memory session design is for one local process.
- The static sample demo is deployed independently. No connector credentials belong in that deployment.

## Verification

```sh
UV_CACHE_DIR="$PWD/.uv-cache" uv run --locked python -m unittest discover -s tests -v
```

Tests use a fake Google provider to verify state, PKCE, replay rejection, token isolation, CSRF, read-only scope, confirmed Trash and restore, cancellation, partial failure and disconnect. No live Google calls are made by the suite. A real Google verification requires OAuth credentials and consent.

For browser verification without contacting Google, start the test-only server with synthetic metadata.

```sh
PYTHONPATH=. UV_CACHE_DIR="$PWD/.uv-cache" uv run --locked python tests/mock_server.py
```

With Playwright available, run the browser regression from another shell in `live/`.

```sh
CHROMIUM_PATH=/usr/bin/chromium node --test tests/browser.cjs
```

The browser intercepts the Google consent request and drives the callback, one-time confirmation, and disconnect against the fake provider.
