# Inbox Cleaner

A browser-based sample inbox for reversible bulk email organization. Try searching for “November”, moving the invoice to Trash, and restoring it. All 12 messages are synthetic and the demo needs no account.

## Run locally

From the repository root, serve the static site with Python 3.

```sh
python3 -m http.server 3001 --bind 127.0.0.1
```

Open `http://127.0.0.1:3001/`. The site uses HTML, CSS and JavaScript modules. It needs no application dependencies, build command, account, or configuration.

## Implemented workflow

- Search sender, subject and category together with an explicit category filter.
- Review current inbox, unread and trash totals. Select visible messages in bulk.
- Mark selected messages read or unread, confirm a move to Trash, and restore messages.
- Reload and continue with this browser's saved read and trash state, or reset the sample inbox.
- Navigate with a keyboard, cancel confirmation with Escape and inspect status updates through live regions.

`inbox.mjs` contains the pure mailbox operations and saved-state validation. `app.mjs` owns rendering, commands and storage. Only synthetic IDs and read/trash flags are stored locally. Storage failure leaves the active demo usable and shows feedback. The demo has no permanent deletion, mail permissions, telemetry, or network calls to Gmail.

## Checks

From the repository root, run the unit tests with Node.js.

```sh
node --test inbox.test.mjs
```

With the site running and Playwright available to Node, run the browser regression test. For the system Chromium used in development, set `CHROMIUM_PATH` as shown. Set `INBOX_URL` to test a different origin.

```sh
CHROMIUM_PATH=/usr/bin/chromium node --test tests/browser.cjs
```

The browser test exercises filtering, selection, keyboard navigation, confirmation cancellation, trash, restore, reset, reload, narrow layouts, and failure feedback.

## Release

The existing Gmail Cleaner Vercel project serves this static demo. The deployment configuration adds a same-origin script policy and excludes test and connector files. Preview builds can be checked through the pull request. Use a signed-out browser to verify the preview before promoting or merging.

The [separate Flask connector](https://github.com/adarshgoswamii/gmail-cleaner/pull/2) requires authorized Google OAuth consent and is reviewed separately.

## License

MIT. See [LICENSE](LICENSE).
