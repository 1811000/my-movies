// Everything that only thinks: no page, no storage, no network. Tested in tests/logic.test.mjs.

import { OWN } from './posters.js';

// Arabic: short vowels don't count, and letters that are often typed for each other are the same.
export const norm = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ٱ/g, 'ا').replace(/&/g, ' and ')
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
const POSTERS = 'https://images.metahub.space/poster/';
// A picture's address, or the copy inside the app for a poster the library doesn't have.
export const poster = src => { const id = src?.startsWith(POSTERS) && src.match(/\/(tt\d+)\//)?.[1]; return OWN.has(id) ? 'posters/' + id + '.webp' : src; };
export const arabic = s => /[\u0620-\u064a]/.test(s);
// Movies and series by their Arabic name, which the library doesn't know. A row: id, Arabic name, English name, year, 1 to show the English name.
export const fromRow = ([id, ar, en, year, world]) => trim({ id, name: world ? en : ar, releaseInfo: year, poster: POSTERS + 'small/' + id + '/img' });
// The closest names first, then in the order of the list: the best known first.
export function findArabic(q, rows) {
  const t = norm(q), y = t.match(/^(.+) ((?:19|20)\d\d)$/), rank = r => { const n = norm(r[1]); return n === t || (y && n === y[1] && r[3] === y[2]) ? 0 : n.startsWith(t) ? 1 : n.includes(t) ? 2 : 3; };
  return t ? rows.map(r => [rank(r), r]).filter(x => x[0] < 3).sort((a, b) => a[0] - b[0]).slice(0, 25).map(x => fromRow(x[1])).filter(Boolean) : [];
}
export function trim(m) {
  if (!m || !/^tt\d+$/.test(m.id || m.imdb_id) || typeof m.name !== 'string' || !m.name) return null;
  const trailer = (m.trailerStreams?.[0]?.ytId) || m.trailers?.[0]?.source;
  return {
    id: m.id || m.imdb_id, name: m.name.slice(0, 200), year: (String(m.releaseInfo || m.year || '').match(/\d{4}/) || [''])[0],
    out: /^\d{4}-\d\d-\d\d/.test(m.released || '') ? m.released.slice(0, 10) : '',
    poster: https(m.poster) || (OWN.has(m.id || m.imdb_id) ? POSTERS + 'small/' + (m.id || m.imdb_id) + '/img' : null), back: https(m.background), logo: https(m.logo),
    about: typeof m.description === 'string' ? m.description.slice(0, 1500) : '', mins: minutes(m.runtime),
    genres: words(m.genres || m.genre, 5), rating: parseFloat(m.imdbRating) || 0,
    cast: words(m.cast, 8), director: words(m.director, 3),
    trailer: /^[\w-]{6,20}$/.test(trailer || '') ? trailer : null, awards: typeof m.awards === 'string' && m.awards !== 'N/A' ? m.awards.slice(0, 200) : ''
  };
}

// Whole days from today until a day written as 2027-12-17.
export const daysTo = (iso, now = new Date()) => { const [y, m, d] = iso.split('-').map(Number); return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 864e5); };
// Null for a film that is out. Otherwise the days left, or Infinity when only its year is known.
export function wait(f, now = new Date()) {
  if (f?.out) { const n = daysTo(f.out, now); return n > 0 ? n : null; }
  // No day yet. A rating means people have seen it. Without one it isn't out if its year is this one or later,
  // or if it has no length either: such a film is only planned, and its year in the library can be an old guess.
  const y = now.getFullYear();
  return f && !f.rating && (f.year >= y || (!f.mins && (!f.year || f.year > y - 10))) ? Infinity : null;
}
// In theaters: out for 45 days at most, the time most films stay there. Nobody publishes which cinemas still show one.
export const showing = (f, now = new Date()) => { const n = f?.out ? daysTo(f.out, now) : 1; return n <= 0 && n >= -45; };

/* Series. An episode is { s, e, name, at }, `at` being when it airs in milliseconds, 0 when nobody knows. */
export function trimShow(m) {
  const f = trim(m);
  if (!f) return null;
  const seen = new Set(), eps = (Array.isArray(m.videos) ? m.videos : []).map(v => ({ s: v?.season, e: v?.episode ?? v?.number, name: typeof v?.name === 'string' ? v.name.slice(0, 200) : '', at: Date.parse(v?.released || v?.firstAired) || 0 }))
    // Season 0 holds specials and extras.
    .filter(v => Number.isInteger(v.s) && Number.isInteger(v.e) && v.s > 0 && v.e > 0 && !seen.has(key(v)) && seen.add(key(v))).sort((a, b) => a.s - b.s || a.e - b.e);
  return { ...f, years: String(m.releaseInfo || m.year || '').slice(0, 12), going: m.status === 'Continuing', eps };
}
export const key = v => v.s + '-' + v.e;
// Where someone is in a series. `done` maps an episode's key to when it was ticked.
export function progress(show, now = Date.now()) {
  const eps = show.info?.eps || [], done = show.done || {}, aired = eps.filter(v => v.at && v.at <= now), left = aired.filter(v => !done[key(v)]);
  const soon = eps.filter(v => v.at > now).sort((a, b) => a.at - b.at)[0] || null, count = eps.filter(v => done[key(v)]).length;
  return { next: left[0] || null, left: left.length, aired: aired.length, count, soon, kind: !eps.length || left.length ? 'watch' : soon || show.info.going ? 'wait' : 'done' };
}
export function readShows(text) {
  const d = JSON.parse(text);
  return (Array.isArray(d?.series) ? d.series : []).filter(x => x && /^tt\d+$/.test(x.id) && typeof x.title === 'string' && x.title).map(x => ({
    id: x.id, title: x.title.slice(0, 200), added: x.added > 0 ? x.added : Date.now(), ...(x.pin > 0 && { pin: x.pin }), poster: https(x.poster), info: null,
    done: Object.fromEntries(Object.entries(x.done || {}).filter(([k, t]) => /^\d+-\d+$/.test(k) && Number.isFinite(t) && t > 0))
  }));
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
// Movies for a mood that end within `mins` minutes; 0 is any length.
export const fits = (movies, mood, mins = 0) => movies.filter(m => (!MOODS[mood]?.genres || m.info?.genres.some(g => MOODS[mood].genres.includes(g))) && (!mins || (m.info?.mins > 0 && m.info.mins <= mins)));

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

/* Parts of the same story. */
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 }, NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
// "Dune: Part Two" is part 2 of "dune", "Iron Man" part 1 of "iron man". Big numbers belong to the name, as in Blade Runner 2049.
export function part(name) {
  const t = norm(name.replace(/[:–—-]/g, ' ')).trim(), m = t.match(/^(.+?) (?:(?:part|chapter|vol|volume) )?(\d{1,2}|[ivx]+|one|two|three|four|five|six)$/), n = m && (ROMAN[m[2]] || NUMBERS[m[2]] || +m[2]);
  return n ? { base: m[1], n } : { base: t, n: 1 };
}
// The smallest series a film is in is its own. Bigger ones are lists, studios or whole universes. `rows` are [series, film].
export function ownSeries(rows, id) {
  const all = new Map();
  for (const [s, f] of rows) all.set(s, (all.get(s) || new Set()).add(f));
  const own = [...all.values()].filter(x => x.has(id) && x.size > 1 && x.size <= 12).sort((a, b) => a.size - b.size)[0];
  return own ? [...own].filter(x => x !== id) : [];
}
// The name a whole series shares: "avatar" for "Avatar: The Way of Water", "shrek" for "Shrek 2".
export const stem = name => part(name.split(/:| [-–—] /)[0]).base;
export const planned = f => !f.out && !f.rating;
// The next part first (`next` is the one known to follow), then the earlier ones from part 1 on, then the later ones.
export function inOrder(film, parts, next) {
  // No day and no rating means it isn't made yet, whatever its year says: last.
  const at = f => f.out || (planned(f) ? '9998-' : '') + (f.year || '9999') + '-99', mine = at(film), num = f => f.name ? part(f.name).n : 1;
  // Two numbered parts go by their number, the rest by day.
  const by = (a, b) => (num(a) > 1 && num(b) > 1 && stem(a.name) === stem(b.name) && num(a) - num(b)) || at(a).localeCompare(at(b)), later = parts.filter(f => at(f) > mine || f.id === next).sort(by);
  const first = later.find(f => f.id === next) || later[0];
  return [...first ? [first] : [], ...parts.filter(f => !later.includes(f)).sort(by), ...later.filter(f => f !== first)];
}

/* Everything one person made. `rows` is Wikidata's answer. Series, episodes, shorts, games, shows and music videos are left out. */
const NOT_FILMS = new Set('Q5398426 Q1259759 Q24862 Q17517379 Q21191270 Q1983062 Q653916 Q1261214 Q15416 Q3464665 Q7889 Q117467246 Q581714 Q63952888 Q526877 Q193977 Q21664088 Q1366112 Q7725310 Q21188110 Q18224480'.split(' '));
export function works(rows, now = new Date()) {
  const all = new Map();
  for (const b of rows) {
    const id = b.i?.value, name = b.name?.value, kinds = (b.kinds?.value || '').split(' '), day = /^\d{4}-\d\d-\d\d/.test(b.day?.value || '') ? b.day.value.slice(0, 10) : '', known = +b.links?.value || 0;
    if (!/^tt\d+$/.test(id) || !name || !known || kinds.some(k => NOT_FILMS.has(k))) continue;
    // Somebody filmed as themselves is not a role, so documentaries only count for who made them.
    const roles = (b.roles?.value || '').split(' ');
    if (kinds.includes('Q93204') && !roles.includes('d')) continue;
    if (all.has(id)) continue;
    const n = day ? daysTo(day, now) : 1;
    all.set(id, { id, name: name.slice(0, 200), year: day.slice(0, 4), out: day, known, later: n > 0 });
  }
  return [...all.values()].sort((a, b) => b.known - a.known);
}
// The name of a collection: what its titles share, or else the title of its first film.
export function setName(list) {
  const own = list.map(f => stem(f.name)), most = own.find(s => own.filter(x => x === s).length > 1), f = list.find(x => stem(x.name) === most) || list[0], short = f.name.split(/:| [-–—] /)[0];
  return most ? short.replace(/,?\s+(?:(?:part|chapter|vol\.?|volume)\s+)?(?:\d{1,2}|[IVX]+|one|two|three|four|five|six)$/i, '') : f.name;
}
// A collection in the order its films came out. Those without a day yet are last.
export const byDay = list => [...list].sort((a, b) => (planned(a) ? '9999' : a.out || a.year + '-99').localeCompare(planned(b) ? '9999' : b.out || b.year + '-99'));

/* The story of a year: one page for each thing worth telling. Pages with nothing to say are left out. Year 0 is all time. */
export function storyPages(movies, year) {
  const all = watched(movies, year), s = stats(movies, year), pages = [{ kind: 'start', all: [...all].sort((a, b) => (b.extra?.rating || 0) - (a.extra?.rating || 0)) }];
  if (!all.length) return [];
  pages.push({ kind: 'time', total: s.total, hours: s.hours });
  if (s.genres.length) pages.push({ kind: 'genre', genres: s.genres.slice(0, 4) });
  const most = Math.max(...s.months);
  if (year && s.months.filter(Boolean).length > 1) pages.push({ kind: 'months', months: s.months, best: s.months.indexOf(most), most });
  // Someone seen once is no news. An actor comes before a director.
  const who = (key, role) => { const [name, n] = count(all.flatMap(m => m.info?.[key] || []))[0] || []; return n > 1 ? { kind: 'person', role, name, films: all.filter(m => m.info?.[key]?.includes(name)) } : null; }, person = who('cast', 'actor') || who('director', 'director');
  if (person) pages.push(person);
  const long = all.filter(m => m.info?.mins).sort((a, b) => b.info.mins - a.info.mins);
  if (long.length > 1) pages.push({ kind: 'longest', film: long[0] });
  const again = all.map(m => [views(m).filter(t => inYear(t, year)).length, m]).sort((a, b) => b[0] - a[0])[0];
  if (again[0] > 1) pages.push({ kind: 'again', film: again[1], times: again[0] });
  const best = all.filter(m => m.extra?.rating >= 3.5).sort((a, b) => b.extra.rating - a.extra.rating).slice(0, 3);
  if (best.length) pages.push({ kind: 'best', films: best });
  return [...pages, { kind: 'end' }];
}
// The year to look back on: this one in December, the last one in January. Otherwise none.
export const lookBack = (now = new Date()) => now.getMonth() === 11 ? now.getFullYear() : now.getMonth() === 0 ? now.getFullYear() - 1 : 0;

/* The diary: months with movies in them, the latest first. `days` holds the movies of each day, an array for day 1, 2, 3… */
export function diary(movies) {
  const all = new Map();
  for (const m of movies) for (const t of new Set(views(m).filter(dated))) {
    const d = new Date(t), k = d.getFullYear() * 12 + d.getMonth();
    if (!all.has(k)) all.set(k, { year: d.getFullYear(), month: d.getMonth(), days: Array.from({ length: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }, () => []), total: 0, mins: 0 });
    const x = all.get(k), day = x.days[d.getDate() - 1];
    x.total++; x.mins += m.info?.mins || 0;
    if (!day.includes(m)) day.push(m);
  }
  return [...all].sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

/* The battle. `b.score` maps a movie's key to [points, fights]; `b.met` lists the latest pairs. Points start from the stars it has. */
export const fighter = m => m.extra?.imdb || m.id;
const points = (m, b) => b.score?.[fighter(m)]?.[0] ?? 1000 + ((m.extra?.rating || 3) - 3) * 80, fights = (m, b) => b.score?.[fighter(m)]?.[1] || 0;
const pairKey = (x, y) => [fighter(x), fighter(y)].sort().join('|');
// The movie that fought least, against one about as good that it hasn't met lately.
export function nextPair(movies, b, rand = Math.random) {
  if (movies.length < 2) return null;
  const order = list => list.map(([n, m]) => [n + rand() * 30, m]).sort((x, y) => x[0] - y[0])[0][1];
  const one = order(movies.map(m => [fights(m, b) * 200 - points(m, b) / 4, m]));
  const two = order(movies.filter(m => m !== one).map(m => [Math.abs(points(m, b) - points(one, b)) + fights(m, b) * 25 + (b.met?.includes(pairKey(one, m)) ? 5000 : 0), m]));
  return rand() < .5 ? [one, two] : [two, one];
}
// `won` is 1 when the first movie is better, 0 when the second is, .5 when it's too close to call.
export function fight(b, x, y, won) {
  const px = points(x, b), py = points(y, b), step = 64 * (won - 1 / (1 + 10 ** ((py - px) / 400))), key = pairKey(x, y);
  return { score: { ...b.score, [fighter(x)]: [Math.round(px + step), fights(x, b) + 1], [fighter(y)]: [Math.round(py - step), fights(y, b) + 1] }, met: [...(b.met || []).filter(k => k !== key), key].slice(-200) };
}
export const ranking = (movies, b) => movies.filter(m => fights(m, b)).sort((x, y) => points(y, b) - points(x, b) || fights(y, b) - fights(x, b));
export function readBattle(b) {
  if (!b || typeof b.score !== 'object' || !b.score) return null;
  const score = Object.fromEntries(Object.entries(b.score).filter(([k, v]) => /^[\w-]{1,64}$/.test(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) && v[1] > 0).slice(0, 5000));
  return Object.keys(score).length ? { score, met: Array.isArray(b.met) ? b.met.filter(k => typeof k === 'string').slice(-200) : [] } : null;
}
