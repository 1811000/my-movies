# Popcorn (was My movies)

The repository, address and storage keep the old name on purpose: changing them would lose the app on the phone.

A movie list for the iPhone Home Screen: https://1811000.github.io/my-movies/ (GitHub Pages, branch `main`). Merging to `main` updates the phone.

**With every change, raise `VERSION` in `sw.js`.** Phones open the saved copy and update themselves when nothing is open.

| File | What it does |
| --- | --- |
| `index.html`, `app.css` | the frame, icons and look |
| `app.js` | pages, gestures, storage, sync |
| `coming.json` | the first Coming soon list; after that the app refreshes it itself once a day (films from Wikidata, series and days from Cinemeta) |
| `posters/`, `posters.js` | posters the free library doesn't have (from elCinema and TVmaze, for personal use), and the list of their ids |
| `egypt.json` | Egyptian movies by Arabic name (Wikidata: id, Arabic name, English name, year), and the rows of the Egyptian page in Discover |
| `shows.json` | series by Arabic name, for searching in Arabic: Arab ones the library has episodes for, and world-famous ones (`1` at the end: shown with its English name) |
| `logic.js` | matching, sorting, numbers, suggestions, backup checks (no page, no network) |
| `sw.js` | opens offline, keeps posters already seen |
| `sync/` | the Cloudflare Worker `my-movies-sync`. Merging does not deploy it |

**Storage, never rename:** IndexedDB `my-movies`, store `movies`: `{ id, title, watchedAt, photo, added, extra: { imdb, rating, note, pin, seen }, info, dirty }`. `watchedAt: 1` means watched on an unknown day. `seen` lists earlier times it was watched. `info` is a copy of the film's details and is not synced; `_sync` holds the sync code. `localStorage` `my-movies.prefs` holds the theme, sorting, recent searches, the year shown in the stats, the yearly goal and the movie battle's points (`battle`, also in the backup, not synced).

Series live apart, in IndexedDB `popcorn-series`, store `series`: `{ id, title, poster, added, info, at, done: { "season-episode": time } }`. They are in the backup but not in syncing: an older sync server would turn them into movies.

Movie details and posters come from Cinemeta (Stremio's public library, no key). The photo search on the shared `dailyjoy-push` Worker (`/photo`) runs only when "Find photos" is tapped in Add or Edit movie, never by itself.

People and collections: tapping a name on a movie page asks Wikidata for everything that person made; collections come from the series a watched film belongs to there, and their films from `findParts`. Both are kept on the phone for a week.

Themes: one `[data-theme=…]` line of colours at the top of `app.css` and one name in `THEMES` in `app.js`. Use the colour names, never a fixed colour, except for text on pictures.

Tests: `node --test tests/logic.test.mjs tests/app.test.mjs sync/worker.test.mjs` (the app tests need Playwright).
