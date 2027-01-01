# Popcorn (was My movies)

The repository, address and storage keep the old name on purpose: changing them would lose the app on the phone.

A movie list for the iPhone Home Screen: https://1811000.github.io/my-movies/ (GitHub Pages, branch `main`). Merging to `main` updates the phone.

**With every change, raise `VERSION` in `sw.js`.** Phones open the saved copy and update themselves when nothing is open.

| File | What it does |
| --- | --- |
| `index.html`, `app.css` | the frame, icons and look |
| `app.js` | pages, gestures, storage, sync |
| `logic.js` | matching, sorting, numbers, suggestions, backup checks (no page, no network) |
| `sw.js` | opens offline, keeps posters already seen |
| `sync/` | the Cloudflare Worker `my-movies-sync`. Merging does not deploy it |

**Storage, never rename:** IndexedDB `my-movies`, store `movies`: `{ id, title, watchedAt, photo, added, extra: { imdb, rating, note, pin }, info, dirty }`. `info` is a copy of the film's details and is not synced; `_sync` holds the sync code. `localStorage` `my-movies.prefs` holds sorting and recent searches.

Movie details and posters come from Cinemeta (Stremio's public library, no key). Photos for movies it doesn't know come from the shared `dailyjoy-push` Worker (`/photo`).

Tests: `node --test tests/logic.test.mjs tests/app.test.mjs sync/worker.test.mjs` (the app tests need Playwright).
