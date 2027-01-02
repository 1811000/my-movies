// Everything that only thinks: no page, no storage, no network. Tested in tests/logic.test.mjs.

export const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ')
  .replace(/['’`.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// "148 min", "2h 28min", "90" -> minutes
export function minutes(v) {
  const s = String(v || ''), h = s.match(/(\d+)\s*h/i), m = s.match(/(\d+)\s*m/i);
  return h || m ? (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) : parseInt(s, 10) || 0;
}
export const length = m => !m ? '' : m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + m % 60 + 'm' : '');

const https = u => typeof u === 'string' && /^https:\/\/[^\s"'()<>\\]+$/.test(u) ? u : null;
const words = (v, n) => (Array.isArray(v) ? v : v ? String(v).split(/\s*,\s*/) : []).filter(x => typeof x === 'string' && x).slice(0, n);

// One movie from the movie database, cut down to what the app shows. Nothing from outside is trusted to be the right kind.
export function trim(m) {
  if (!m || !/^tt\d+$/.test(m.id || m.imdb_id) || typeof m.name !== 'string' || !m.name) return null;
  const trailer = (m.trailerStreams?.[0]?.ytId) || m.trailers?.[0]?.source;
  return {
    id: m.id || m.imdb_id, name: m.name.slice(0, 200), year: (String(m.releaseInfo || m.year || '').match(/\d{4}/) || [''])[0],
    poster: https(m.poster), back: https(m.background), logo: https(m.logo),
    about: typeof m.description === 'string' ? m.description.slice(0, 1500) : '', mins: minutes(m.runtime),
    genres: words(m.genres || m.genre, 5), rating: parseFloat(m.imdbRating) || 0,
    cast: words(m.cast, 8), director: words(m.director, 3),
    trailer: /^[\w-]{6,20}$/.test(trailer || '') ? trailer : null, awards: typeof m.awards === 'string' && m.awards !== 'N/A' ? m.awards.slice(0, 200) : ''
  };
}

// Finds the film a typed title means, or nothing when unsure. "Dune 2021" and "Dune (1984)" pick the year.
export function match(title, found) {
  const t = norm(title), y = t.match(/^(.+) ((?:19|20)\d\d)$/);
  return found.find(f => norm(f.name) === t) || (y && found.find(f => norm(f.name) === y[1] && f.year === y[2])) || null;
}

export const SORTS = { added: 'Recently added', short: 'Shortest first', best: 'Highest rated', az: 'A to Z' };
export function arrange(movies, { genre, short, sort } = {}) {
  const by = {
    added: (a, b) => (b.extra?.pin || b.added) - (a.extra?.pin || a.added),
    short: (a, b) => (a.info?.mins || 1e9) - (b.info?.mins || 1e9),
    best: (a, b) => (b.info?.rating || 0) - (a.info?.rating || 0),
    az: (a, b) => a.title.localeCompare(b.title)
  };
  return movies.filter(m => (!genre || m.info?.genres.includes(genre)) && (!short || (m.info?.mins > 0 && m.info.mins <= 120))).sort(by[sort] || by.added);
}

export function count(list) {
  const n = new Map();
  for (const x of list) n.set(x, (n.get(x) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

// A movie watched on an unknown day keeps the smallest time there is, which the sync server and older versions accept as watched.
export const NO_DATE = 1, dated = t => t > 1e9;

// Every time a movie was watched, oldest first. The latest is `watchedAt`; earlier ones are in `extra.seen`,
// where they also stay when the movie goes back on My List to be watched again.
export const views = m => [...(m.extra?.seen || []), ...(m.watchedAt ? [m.watchedAt] : [])].sort((a, b) => a - b);
export const withViews = (m, list) => { const all = [...list].sort((a, b) => a - b), last = all.pop() || null; return { ...m, watchedAt: last, extra: cleanExtra({ ...m.extra, seen: all }) }; };
const inYear = (t, year) => !year || (dated(t) && new Date(t).getFullYear() === year);

// Without a year: everything ever watched, movies without a date included.
export const watched = (movies, year) => movies.filter(m => views(m).some(t => inYear(t, year)));
// A movie watched twice counts twice in the movies, hours and months, and once in the genres and directors.
export function stats(movies, year) {
  const all = watched(movies, year), rated = all.filter(m => m.extra?.rating), months = Array(12).fill(0);
  let total = 0, mins = 0;
  for (const m of all) for (const t of views(m)) if (inYear(t, year)) { total++; mins += m.info?.mins || 0; if (dated(t)) months[new Date(t).getMonth()]++; }
  return {
    total, hours: Math.round(mins / 60),
    average: rated.length ? rated.reduce((s, m) => s + m.extra.rating, 0) / rated.length : 0, months,
    genres: count(all.flatMap(m => m.info?.genres || [])).slice(0, 5), directors: count(all.flatMap(m => m.info?.director || [])).slice(0, 3),
    best: rated.sort((a, b) => b.extra.rating - a.extra.rating)[0] || null
  };
}

// How a yearly goal is going: how full the bucket is, and how many movies ahead (or behind, below zero) of an even pace.
export function pace(done, goal, now = new Date()) {
  const start = new Date(now.getFullYear(), 0, 1), end = new Date(now.getFullYear() + 1, 0, 1);
  return { full: goal ? Math.min(1, done / goal) : 0, ahead: done - Math.floor(goal * (now - start) / (end - start)) };
}

// Films from `pool` that fit what was saved, watched and loved. A low rating counts against a genre.
export function suggest(movies, pool) {
  const taste = new Map(), have = new Set(movies.map(m => m.extra?.imdb).filter(Boolean)), names = new Set(movies.map(m => norm(m.title)));
  for (const m of movies) for (const g of m.info?.genres || []) taste.set(g, (taste.get(g) || 0) + (m.extra?.rating ? m.extra.rating - 2.5 : .5));
  const seen = new Set();
  const score = f => f.genres.reduce((s, g) => s + (taste.get(g) || 0), 0) / Math.sqrt(f.genres.length || 1) + f.rating / 4;
  return taste.size ? pool.filter(f => !have.has(f.id) && !names.has(norm(f.name)) && !seen.has(f.id) && seen.add(f.id)).map(f => [score(f), f]).sort((a, b) => b[0] - a[0]).slice(0, 20).map(x => x[1]) : [];
}

export const MOODS = {
  any: { label: 'Anything', genres: null }, funny: { label: 'Make me laugh', genres: ['Comedy'] }, thrill: { label: 'Keep me on edge', genres: ['Thriller', 'Action', 'Crime', 'Mystery'] },
  love: { label: 'Something romantic', genres: ['Romance'] }, scary: { label: 'Scare me', genres: ['Horror'] }, dream: { label: 'Another world', genres: ['Fantasy', 'Sci-Fi', 'Adventure', 'Animation'] }, deep: { label: 'Make me think', genres: ['Drama', 'Biography', 'History', 'Documentary'] }
};
export const fits = (movies, mood, short) => movies.filter(m => (!MOODS[mood]?.genres || m.info?.genres.some(g => MOODS[mood].genres.includes(g))) && (!short || (m.info?.mins > 0 && m.info.mins <= 120)));

// A backup file back into movies. Throws on a file that isn't one.
export function readBackup(text) {
  const d = JSON.parse(text);
  if (d?.app !== 'my-movies' || !Array.isArray(d.movies)) throw Error('not a backup');
  const time = n => Number.isFinite(n) && n > 0;
  return d.movies.filter(m => m && /^[\w-]{1,64}$/.test(m.id) && m.id !== '_sync' && typeof m.title === 'string' && m.title.trim() && time(m.added)).map(m => ({
    id: m.id, title: m.title.slice(0, 200), added: m.added, watchedAt: time(m.watchedAt) ? m.watchedAt : null,
    photo: typeof m.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z\d+/=]+$/.test(m.photo) ? m.photo : null, extra: cleanExtra(m.extra)
  }));
}
export function cleanExtra(e) {
  if (!e || typeof e !== 'object') return {};
  const o = {};
  if (/^tt\d+$/.test(e.imdb)) o.imdb = e.imdb;
  if (e.rating >= .5 && e.rating <= 5) o.rating = Math.round(e.rating * 2) / 2;
  if (typeof e.note === 'string' && e.note) o.note = e.note.slice(0, 2000);
  if (Number.isFinite(e.pin) && e.pin > 0) o.pin = e.pin;
  const seen = Array.isArray(e.seen) ? e.seen.filter(t => Number.isFinite(t) && t > 0).slice(-100) : [];
  if (seen.length) o.seen = seen;
  return o;
}
