import { norm, length, trim, match, SORTS, arrange, count, stats, watched, views, withViews, pace, wait, showing, daysTo, trimShow, progress, key, readShows, NO_DATE, dated, suggest, MOODS, fits, readBackup, cleanExtra, part, stem, planned, ownSeries, inOrder, works, setName, byDay, storyPages, lookBack, diary, nextPair, fight, ranking, readBattle, poster as inApp, arabic, findArabic, fromRow } from './logic.js';

const PHOTO_API = 'https://dailyjoy-push.asser1811.workers.dev/photo';
const SYNC_API = 'https://my-movies-sync.asser1811.workers.dev';
const INFO_API = 'https://v3-cinemeta.strem.io';   // free movie details, no key and no account
const $ = id => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const SPRING = 'cubic-bezier(.22,1,.36,1)';
let movies = [], tab = 'list', ready = false;

/* ---------- small helpers ---------- */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || (v === false && !k.startsWith('aria-'))) continue;
    if (k === 'class') n.className = v; else if (k.startsWith('on')) n[k] = v; else if (k === 'text') n.textContent = v; else n.setAttribute(k, v === true && !k.startsWith('aria-') ? '' : v);
  }
  n.append(...kids.filter(k => k != null && k !== false));
  return n;
}
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), u = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.append(u);
  return s;
}
// Making a date formatter is slow on a phone, so each kind is made once.
const formats = new Map();
const format = (date, how) => { const k = JSON.stringify(how); if (!formats.has(k)) formats.set(k, new Intl.DateTimeFormat(undefined, how)); return formats.get(k).format(date); };
const day = t => format(new Date(t), { day: 'numeric', month: 'short', year: 'numeric' });
const isoDay = t => { const d = new Date(t); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const move = (n, frames, ms = 420, easing = SPRING) => n.animate(frames, { duration: calm.matches ? 1 : ms, easing, fill: 'both' });
// Work that can wait does: until a page or window has stopped moving, or for the next free frame.
const pause = ms => new Promise(ok => setTimeout(ok, calm.matches ? 0 : ms));
const nextFrame = () => new Promise(ok => { const t = setTimeout(ok, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok(); })); });
// Adds a list to the page a few at a time, one lot a frame, for as long as the page is still wanted.
async function drip(list, add, n, wanted) {
  if (calm.matches && list.length) return add(list.splice(0));
  while (list.length) { await nextFrame(); if (!wanted()) return; add(list.splice(0, n)); }
}
// A light tap under the finger where the iPhone allows it: flipping a hidden system switch.
const tick = (() => {
  const label = el('label', { style: 'position:fixed;left:-99px;top:0;opacity:0', 'aria-hidden': 'true' }, el('input', { type: 'checkbox', switch: true, tabindex: '-1' }));
  document.body.append(label);
  return () => { try { navigator.vibrate ? navigator.vibrate(8) : label.click(); } catch { /* only a nicety */ } };
})();

/* ---------- movies and their photos live in this browser, in IndexedDB ---------- */
const opening = new Promise((ok, no) => {
  const q = indexedDB.open('my-movies', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('movies', { keyPath: 'id' });
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
async function store(mode, run) {
  const tx = (await opening).transaction('movies', mode), q = run(tx.objectStore('movies'));
  return new Promise((ok, no) => {
    tx.oncomplete = () => ok(q?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
const get = id => store('readonly', s => s.get(id));
const records = () => store('readonly', s => s.getAll());
// dirty marks a change that the other devices don't have yet; a removed movie waits as a marker until they do.
const saved = async () => { await refresh(); sync(); };
async function put(record) { await store('readwrite', s => s.put({ ...record, dirty: crypto.randomUUID() })); navigator.storage?.persist?.(); await saved(); }
// Changes one movie as it is right now, so two changes at once never undo each other. `quiet`: found by the app, not worth syncing.
async function patch(id, fn, quiet) {
  await store('readwrite', s => {
    const q = s.get(id);
    q.onsuccess = () => { const now = q.result; if (now && !now.deleted) { const next = fn(now); if (next) s.put(quiet ? next : { ...next, dirty: crypto.randomUUID() }); } };
    return q;
  });
  if (quiet) await refresh(); else await saved();
}
const extra = (id, more) => patch(id, m => ({ ...m, extra: cleanExtra({ ...m.extra, ...more }) }));
const SYNC = '_sync';   // the sync code and position sit beside the movies under this id, so both change together
async function refresh() {
  movies = (await records()).filter(r => r.id !== SYNC && !r.deleted);
  for (const m of movies) if (m.info && m.info.id !== m.extra?.imdb) m.info = null;
  render();
}
const byId = id => movies.find(m => m.id === id);
const byFilm = imdb => movies.find(m => m.extra?.imdb === imdb);
const guard = async run => { try { await run(); return true; } catch (e) { console.error(e); toast('That didn’t save. This device may be out of space.'); return false; } };

/* ---------- sync between devices ---------- */
const SYNC_ERRORS = { no_list: 'No list has that code. Check it and try again.', busy: 'Too many tries. Wait a minute, then try again.', full: 'Your synced list is full. Remove some movies first.', no_room: 'No more synced lists can be made.' };
async function syncApi(path, body) {
  const res = await fetch(SYNC_API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const data = await res.json();
  if (!res.ok) throw Object.assign(Error(SYNC_ERRORS[data.error] || 'Syncing isn’t working right now.'), { known: true });
  return data;
}
async function syncOnce() {
  for (;;) {
    const all = await records(), me = all.find(r => r.id === SYNC);
    if (!me) return false;
    const waiting = all.filter(r => r.dirty), sent = waiting.slice(0, 4);
    const got = await syncApi('/sync', { code: me.code, since: me.cursor, changes: sent.map(({ id, title, watchedAt, photo, added, extra, deleted }) => ({ id, movie: deleted ? null : { title, watchedAt, photo, added, extra: cleanExtra(extra) } })) });
    // One transaction, so a change made meanwhile is never overwritten or marked as sent.
    await store('readwrite', s => {
      const q = s.get(SYNC);
      q.onsuccess = () => {
        if (q.result?.code !== me.code) return;
        s.put({ ...me, cursor: got.cursor });
        for (const { id, dirty } of sent) {
          const now = s.get(id);
          now.onsuccess = () => {
            if (now.result?.dirty !== dirty) return;
            if (now.result.deleted) s.delete(id); else s.put({ ...now.result, dirty: null });
          };
        }
        for (const { id, movie } of got.changes) {
          const now = s.get(id);
          now.onsuccess = () => {
            if (now.result?.dirty) return;
            if (!movie) return s.delete(id);
            // A device with an older app sends no extras: keep the ones here.
            s.put({ ...now.result, ...movie, extra: movie.extra || now.result?.extra || {}, id, dirty: null });
          };
        }
      };
      return q;
    });
    if (got.changes.length) await refresh();
    if (!got.more && waiting.length === sent.length) return true;
  }
}
let syncing = null, again = false, syncText = '';
const setSync = t => { syncText = t; const n = $('syncState'); if (n) n.textContent = t; };
function sync() {
  again = true;
  return syncing ??= (async () => {
    try {
      let on;
      while (again) { again = false; on = await syncOnce(); }
      setSync(on ? 'Up to date.' : '');
    } catch (e) {
      console.error(e);
      setSync((e.known ? e.message : 'Can’t connect.') + ' Your changes are safe here and will sync later.');
    } finally { syncing = null; }
  })();
}
async function link(code) {
  const all = await records();
  await store('readwrite', s => {
    for (const r of all) if (r.deleted) s.delete(r.id); else s.put({ ...r, dirty: crypto.randomUUID() });
    return s.put({ id: SYNC, code, cursor: 0 });
  });
  navigator.storage?.persist?.();
  setSync('Syncing…');
  sync();
}

/* ---------- movie details from the web, kept on the phone for next time ---------- */
const DATA = 'my-movies-data';
async function web(path, hours, shape) {
  const url = INFO_API + path, box = await caches.open(DATA).catch(() => null);
  const old = await box?.match(url).then(r => r?.json()).catch(() => null);
  // Details kept by an older version have no release day in them: those are fetched again.
  const lacking = old && [].concat(old.data).some(f => f?.out === undefined);
  if (old && !lacking && Date.now() - old.at < hours * 36e5) return old.data;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw Error('status ' + res.status);
    const data = shape(await res.json());
    await box?.put(url, new Response(JSON.stringify({ at: Date.now(), data }))).catch(() => {});
    return data;
  } catch (e) { if (old) return old.data; throw e; }
}
const films = d => (d.metas || []).map(trim).filter(Boolean);
const catalog = (id, opts = '', hours = 12) => web(`/catalog/movie/${id}${opts && '/' + opts}.json`, hours, films);
const lookup = (id, hours = 24 * 14) => web(`/meta/movie/${id}.json`, hours, d => { const f = trim(d.meta); if (!f) throw Error('no details'); return { ...f, id }; });
const searches = new Map();
// Lists that come with the app: egypt.json has Egyptian movies and the rows of their page, shows.json has series.
const lists = {};
const listed = name => lists[name] ??= fetch(name + '.json').then(r => r.ok ? r.json() : Promise.reject(Error('status ' + r.status))).catch(e => { delete lists[name]; throw e; });
async function searchFilms(q) {
  if (arabic(q)) return findArabic(q, (await listed('egypt')).movies);
  const k = norm(q);
  if (!searches.has(k)) searches.set(k, catalog('top', 'search=' + encodeURIComponent(q), 24).catch(e => { searches.delete(k); throw e; }));
  return searches.get(k);
}

// Fills in year, length, genres and the rest for movies that only have a title. Keeps their title and photo.
let filling = false;
const unknown = new Set();   // films without details in the library: asked once each time the app opens
async function fill() {
  if (filling || !navigator.onLine) return;
  filling = true;
  try {
    for (;;) {
      const m = movies.find(x => !x.info && !unknown.has(x.id + x.title) && (x.extra?.imdb || x.tried !== x.title || arabic(x.title)));
      if (!m) break;
      const hit = m.extra?.imdb ? null : match(m.title, await searchFilms(m.title)), id = m.extra?.imdb || hit?.id;
      const info = id ? await lookup(id).catch(e => { if (!['no details', 'status 404'].includes(e.message)) throw e; return null; }) : null;
      if (!info) unknown.add(m.id + m.title);
      await patch(m.id, now => now.title !== m.title || (now.extra?.imdb && now.extra.imdb !== id) ? null
        : info ? { ...now, info, extra: { ...now.extra, imdb: id } } : { ...now, tried: m.title, ...(hit && { extra: { ...now.extra, imdb: id }, poster: hit.poster }) }, true);
    }
    // Release days move, so films that aren't out are looked up again every three days. Older saved details have no day yet.
    for (const m of movies.filter(x => x.info && !x.watchedAt && (x.info.out === undefined ? x.info.year >= new Date().getFullYear() - 1 : wait(x.info)) && !(Date.now() - x.checked < 3 * 864e5))) {
      const info = await lookup(m.extra.imdb, m.info.out === undefined ? 0 : 24);
      await patch(m.id, now => now.extra?.imdb === info.id ? { ...now, info, checked: Date.now() } : null, true);
    }
    await freshShows();
  } catch (e) { console.error(e); } finally { filling = false; drawSets(); }   // no internet: the next opening tries again
}

const REASONS = { limit: 'That’s all the photo searches for today. Try again tomorrow.', month_used_up: 'This month’s photo searches are used up.' };
async function findPhotos(title) {
  const res = await fetch(PHOTO_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q: title.slice(0, 66) + ' movie poster' }), signal: AbortSignal.timeout(30000) });
  const data = await res.json();
  if (!res.ok) throw Error(REASONS[data.error] || 'The photo search isn’t working right now.');
  return data.photos.map(p => p.src).filter(src => /^data:image\/(jpeg|png|webp);base64,[a-z\d+/=]+$/i.test(src));
}
async function toJpeg(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight)), canvas = el('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', .82);
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- message with Undo ---------- */
let undoRun = null, toastTimer;
function toast(text, run, label = 'Undo') {
  undoRun = run || null;
  $('msg').textContent = text;
  $('undo').hidden = !run;
  $('undo').textContent = label;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, run ? 6000 : 3500);
}
function hideToast() { $('toast').classList.remove('show'); undoRun = null; }
$('undo').onclick = async () => { const run = undoRun; hideToast(); if (run) await guard(run); };

/* ---------- what you can do with a movie ---------- */
const noon = (y, m, d) => Math.min(new Date(y, m, d, 12).getTime(), Date.now());
const watchedText = (title, t) => title + (!dated(t) || isoDay(t) === isoDay(Date.now()) ? ' marked as watched' : ' watched on ' + day(t));
// Every way of marking a movie watched asks for the day first. Without a day it is still marked watched.
function askWhen(title, save) {
  let chosen = 0;
  openSheet('When did you watch it?', (box, close) => {
    const pick = t => { chosen = t; close(); }, now = new Date(), before = noon(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const row = (label, t) => el('button', { class: 'line', onclick: () => pick(t || Date.now()) }, el('span', { text: label }), el('span', { class: 'soft', text: day(t || now) }));
    // The iPhone's date wheel reports every turn, so another day is only saved with the button.
    const date = el('input', { type: 'date', 'aria-label': 'Another day', max: isoDay(now) }), shown = el('span', { class: 'soft', text: 'Choose' }), done = el('button', { class: 'btn white wide', text: 'Skip the date' });
    date.oninput = date.onchange = () => {
      const [y, m, d] = date.value.split('-').map(Number);
      chosen = date.value && y > 1900 ? noon(y, m - 1, d) : 0;
      done.textContent = chosen ? 'Save' : 'Skip the date';
      shown.textContent = chosen ? day(chosen) : 'Choose';
    };
    done.onclick = close;
    box.append(el('p', { class: 'soft', style: 'margin:-4px 0 14px', text: title }), el('div', { class: 'group' }, row('Today'), row('Yesterday', before), el('div', { class: 'line' }, el('span', { text: 'Another day' }), shown, icon('next'), date)), done);
  }, { onclose: () => save(chosen || NO_DATE) });
}
const askWatched = id => askWhen(byId(id).title, t => setWatched(id, t));
const askAdd = f => askWhen(f.name, t => addFilm(f, t));
// Another viewing of a movie already watched: the earlier days stay, and it counts again.
const askAgain = id => askWhen(byId(id).title, async t => {
  const m = byId(id);
  if (!m) return;
  tick();
  if (await guard(() => patch(id, x => withViews(x, [...views(x), t])))) toast(m.title + ' watched ' + times(views(byId(id)).length), () => patch(id, x => ({ ...x, watchedAt: m.watchedAt, extra: m.extra })));
});
const times = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times';
// Back on My List to be watched once more. The days it was watched stay in the numbers.
async function watchLater(id) {
  const m = byId(id);
  tick();
  if (await guard(() => patch(id, x => ({ ...x, watchedAt: null, extra: cleanExtra({ ...x.extra, pin: undefined, seen: views(x) }) })))) toast(m.title + ' is back on My List', () => patch(id, x => ({ ...x, watchedAt: m.watchedAt, extra: m.extra })));
}
async function addFilm(f, watchedAt = null) {
  if (byFilm(f.id)) return byFilm(f.id).id;
  const id = crypto.randomUUID();
  tick();
  // Search results lack some details; fill() completes them.
  const whole = f.mins && f.genres.length;
  if (!await guard(() => put({ id, title: f.name, watchedAt, photo: null, added: Date.now(), extra: { imdb: f.id }, info: whole ? f : null, poster: f.poster }))) return null;
  toast(watchedAt ? watchedText(f.name, watchedAt) : 'Added to My List', () => put({ id, deleted: true }));
  fill();
  return id;
}
async function setWatched(id, watchedAt) {
  const m = byId(id);
  if (!m) return;
  tick();
  const back = { watchedAt: m.watchedAt, extra: m.extra };
  if (await guard(() => patch(id, x => watchedAt ? withViews({ ...x, extra: { ...x.extra, pin: undefined } }, [...x.extra?.seen || [], watchedAt]) : { ...x, watchedAt, extra: cleanExtra({ ...x.extra, pin: undefined, seen: [] }) }))) toast(watchedAt ? watchedText(m.title, watchedAt) : m.title + ' is back on My List', () => patch(id, x => ({ ...x, ...back })));
}
async function removeMovie(id) {
  const { dirty, ...m } = await get(id);
  if (await guard(() => put({ id, deleted: true }))) toast('Removed ' + m.title, () => put(m));
}
const pin = id => { tick(); return guard(() => extra(id, { pin: Date.now() })).then(ok => ok && toast(byId(id).title + ' is up next')); };
// Everything that could be up next, the one that is now first. A tap puts another there.
function chooseNext(all, choose) {
  tick();
  openSheet('What’s up next?', (box, close) => box.append(...all.map((x, i) => el('div', { class: 'hit', style: 'padding-inline:0' },
    el('button', { class: 'tile', 'aria-current': String(!i), onclick: () => { close(); if (i) choose(x.id); } }, picture(x.pic, x.title), el('span', { style: 'flex:1' }, el('b', { text: x.title }), el('span', { class: 'sub', text: i ? x.line : 'Up next now' })), i ? '' : icon('check'))))));
}
const pinShow = id => { tick(); return guard(() => changeShow(id, x => x && { ...x, pin: Date.now() })).then(ok => ok && toast(byShow(id).title + ' is up next')); };
async function share(v) {
  const text = v.title + (v.year ? ' (' + v.year + ')' : ''), url = v.imdb ? 'https://www.imdb.com/title/' + v.imdb + '/' : undefined;
  try {
    if (navigator.share) await navigator.share({ title: text, text, url });
    else { await navigator.clipboard.writeText(url ? text + ' ' + url : text); toast('Copied'); }
  } catch (e) { if (e.name !== 'AbortError') toast('Sharing isn’t working right now.'); }
}

// One shape for a saved movie and for a film from the web.
function view(x) {
  const m = x.film ? byFilm(x.film.id) : byId(x.id), f = m?.info || x.film || null;
  if (!m && !f) return null;
  return { m, f, id: m?.id, imdb: m?.extra?.imdb || f?.id, title: m?.title || f.name, year: f?.year || '', photo: m?.photo || f?.poster || m?.poster || null, extra: m?.extra || {}, watchedAt: m?.watchedAt || null };
}

/* ---------- pictures ---------- */
const hue = s => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
function setPic(pic, src, title) {
  if (pic.dataset.for === (src || '') + '|' + title) return;
  pic.dataset.for = (src || '') + '|' + title;
  pic.style.setProperty('--h', hue(title));
  pic.replaceChildren(el('span', { text: title }));
  src = inApp(src);
  if (!src) return;
  const img = el('img', { alt: '', decoding: 'async', loading: src.startsWith('data:') ? null : 'lazy' });
  img.onload = () => img.classList.add('on');
  img.onerror = () => img.remove();
  img.src = src;
  if (img.complete && img.naturalWidth) img.classList.add('on');
  pic.append(img);
}
const picture = (src, title) => { const p = el('span', { class: 'pic', 'aria-hidden': 'true' }); setPic(p, src, title); return p; };
const bigger = u => inApp(u)?.replace('/poster/small/', '/poster/large/');

// "In 12 days", or the year when the day isn't known.
const until = f => { const n = wait(f); return n === Infinity ? (f.year >= new Date().getFullYear() ? 'Coming in ' + f.year : 'Not out yet') : n === 1 ? 'Tomorrow' : 'In ' + n + ' days'; };
// Popular films that are in theaters now, the best known first.
const inTheaters = lists => [...new Map(lists.flat().filter(f => showing(f)).map(f => [f.id, f])).values()].slice(0, 20);
const theaterCard = f => { const c = filmCard(f); c.querySelector('.sub').textContent = since(f); return c; };
// My List always shows the row: with nothing saved that is in theaters, popular ones to add stand in it.
let popular = null;
async function theaterIdeas() {
  if (!navigator.onLine || (popular && Date.now() - popular.at < 36e5)) return;
  popular = { at: Date.now(), list: popular?.list || [] };
  const y = new Date().getFullYear(), got = await Promise.allSettled([catalog('top'), catalog('year', 'genre=' + y), catalog('year', 'genre=' + (y - 1))]);
  const list = inTheaters(got.map(r => r.value || []));
  if (!list.length) { popular.at = 0; return; }
  if (list.map(f => f.id).join() !== popular.list.map(f => f.id).join()) { popular.list = list; $('theaterIdeas').replaceChildren(...list.map(theaterCard)); }
  render();
}
const since = f => 'Since ' + format(new Date(f.out + 'T12:00'), { day: 'numeric', month: 'short' });
const dayOf = iso => day(new Date(iso + 'T12:00'));
// Waited for, and out for less than two weeks.
const fresh = m => m.info?.out && m.added < Date.parse(m.info.out) && daysTo(m.info.out) > -14;

// Tells, once and as the app opens, which awaited films are out now. The day is checked again first, because it may have moved.
let telling = false;
async function tellReleased() {
  if (telling || !navigator.onLine) return;
  telling = true;
  try {
    const told = prefs.told || [], out = [];
    for (const m of movies.filter(x => !x.watchedAt && x.info?.out && x.added < Date.parse(x.info.out) && !wait(x.info) && !told.includes(x.id))) {
      const info = await lookup(m.extra.imdb, 0);
      if (wait(info)) await patch(m.id, now => now.extra?.imdb === info.id ? { ...now, info, checked: Date.now() } : null, true);
      else out.push(m.id);
    }
    // Never over something that is open: then it waits for the next time.
    if (!out.length || layers.length || document.hidden) return;
    prefs.told = [...told, ...out].slice(-200); keep();
    tick();
    openSheet(out.length > 1 ? 'These are out now' : 'It’s out now', (box, close) => {
      box.append(...out.map(byId).filter(Boolean).map(m => {
        const pic = picture(m.photo || m.info?.poster || m.poster, m.title);
        return el('div', { class: 'hit', style: 'padding-inline:0' }, el('button', { class: 'tile', onclick: () => openMovie({ id: m.id }, pic) }, pic, el('span', {}, el('b', { text: m.title }), el('span', { class: 'sub', text: 'Came out ' + dayOf(m.info.out) }))));
      }), el('p', { class: 'soft', style: 'font-size:14px;margin:6px 0 16px', text: 'Cinemas in Egypt can have another day.' }),
        el('div', { class: 'acts' }, el('button', { class: 'btn', text: 'Later', onclick: close }), out.length === 1 ? el('button', { class: 'btn white', onclick: () => { close(); pin(out[0]); } }, icon('pin'), 'Watch next') : ''));
    });
  } catch (e) { console.error(e); } finally { telling = false; }
}

// Keeps the same elements for the same movies, so nothing flashes and pressed posters stay put.
function keyed(box, items, key, make, update) {
  box.cards ??= new Map();
  const live = new Set(items.map(key));
  for (const [k, n] of box.cards) if (!live.has(k)) { n.remove(); box.cards.delete(k); }
  items.forEach((item, i) => {
    const k = key(item);
    let n = box.cards.get(k);
    if (!n) box.cards.set(k, n = make(item));
    update(n, item);
    if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
  });
}
const movieCard = m => {
  const pic = el('span', { class: 'pic', 'aria-hidden': 'true' }), tile = el('button', { class: 'tile' }, pic, el('span', { class: 'cap' }), el('span', { class: 'sub' }));
  tile.onclick = () => openMovie({ id: m.id }, pic);
  hold(tile, () => movieMenu({ id: m.id }, pic));
  return el('li', { class: 'card' }, tile);
};
function fillMovieCard(li, m) {
  // Every save looks at every card: one that shows the same as before is left alone.
  const f = m.info, src = m.photo || f?.poster || m.poster, now = [m.title, m.watchedAt, m.extra?.rating, m.extra?.seen, f?.out, f?.year, f?.mins, f?.rating, m.added, isoDay(Date.now())].join('|');
  if (li.shows === now && li.src === src) return;
  li.shows = now; li.src = src;
  const [pic, cap, sub] = li.firstChild.children;
  setPic(pic, m.photo || m.info?.poster || m.poster, m.title);
  cap.textContent = m.title;
  li.querySelector('.mini')?.remove();
  const again = views(m).length;
  sub.textContent = m.watchedAt ? [again > 1 && 'Watched ' + times(again), !m.extra?.rating && again < 2 && dated(m.watchedAt) && day(m.watchedAt)].filter(Boolean).join('') : wait(m.info) ? until(m.info) : showing(m.info) ? since(m.info) : fresh(m) ? 'Out now' : [m.info?.year, length(m.info?.mins)].filter(Boolean).join(' · ');
  sub.hidden = !sub.textContent;
  if (m.watchedAt && m.extra?.rating) li.firstChild.append(el('span', { class: 'stars mini', role: 'img', 'aria-label': m.extra.rating + ' stars', style: '--v:' + m.extra.rating }));
}
const filmCard = (f, tag = 'li') => {
  const pic = picture(f.poster, f.name), plus = el('button', { class: 'quick' }, el('span', {}, icon('plus')));
  const tile = el('button', { class: 'tile', onclick: () => openMovie({ film: f }, pic) }, pic, el('span', { class: 'cap', text: f.name }), el('span', { class: 'sub', text: [f.year, f.rating ? '★ ' + f.rating.toFixed(1) : ''].filter(Boolean).join(' · ') }));
  hold(tile, () => movieMenu({ film: f }, pic));
  plus.onclick = () => quickAdd(f, pic);
  const li = el(tag, { class: 'card', 'data-film': f.id }, tile, plus);
  markQuick(li);
  return li;
};
const quickAdd = (f, pic) => { if (byFilm(f.id)) openMovie({ film: f }, pic); else addFilm(f); };
function markQuick(n) {
  const has = !!byFilm(n.dataset.film), b = n.querySelector('.quick');
  if (!b || (b.dataset.in === String(has))) return;
  b.dataset.in = has;
  b.classList.toggle('in', has);
  b.setAttribute('aria-label', has ? 'On your list' : 'Add to My List');
  b.firstChild.replaceChildren(icon(has ? 'check' : 'plus'));
}

/* ---------- the three pages ---------- */
const prefs = (() => { try { return JSON.parse(localStorage.getItem('my-movies.prefs')) || {}; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem('my-movies.prefs', JSON.stringify(prefs)); } catch { /* the choice lasts until closing */ } };
const filter = { genre: null, short: false };
let upNext = null;

function render() {
  const unseen = movies.filter(m => !m.watchedAt), todo = arrange(unseen.filter(m => !wait(m.info))), soon = unseen.filter(m => wait(m.info)).sort((a, b) => wait(a.info) - wait(b.info) || a.added - b.added), seen = movies.filter(m => m.watchedAt).sort((a, b) => b.watchedAt - a.watchedAt);
  upNext = todo[0] || null;
  $('hero').hidden = !upNext;
  $('empty').hidden = !!upNext || !ready;
  $('emptyRestore').hidden = movies.length > 0;
  if (upNext) {
    const pic = $('heroOpen').firstChild || $('heroOpen').appendChild(el('span', { class: 'pic' })), f = upNext.info;
    setPic(pic, upNext.photo || bigger(f?.poster || upNext.poster), upNext.title);
    $('heroTitle').textContent = upNext.title;
    $('heroOpen').setAttribute('aria-label', 'Open ' + upNext.title);
    $('heroMeta').textContent = [f?.year, length(f?.mins), f?.genres[0]].filter(Boolean).join(' · ');
    $('heroPick').hidden = $('heroSwap').hidden = todo.length < 2;
    $('heroNext').hidden = todo.length > 1;
  } else {
    $('emptyHead').textContent = soon.length ? 'What do you want to watch now?' : seen.length ? 'All watched. What’s next?' : 'What do you want to watch?';
    $('emptyText').textContent = seen.length ? 'Find something new, or look through Discover.' : 'Save every movie someone mentions, then let the app pick one for tonight.';
  }

  const cinema = unseen.filter(m => showing(m.info)).sort((a, b) => b.info.out.localeCompare(a.info.out) || a.added - b.added);
  const ideas = !cinema.length && popular?.list.length > 0;
  $('cinemaBox').hidden = !cinema.length && !ideas;
  $('cinema').hidden = !cinema.length; $('theaterIdeas').hidden = !ideas;
  if (!cinema.length && ready) theaterIdeas().catch(e => console.error(e));
  // A card added in front must not leave the row scrolled past it.
  const start = $('cinema').scrollLeft < 1;
  keyed($('cinema'), cinema, m => m.id, movieCard, fillMovieCard);
  if (start) $('cinema').scrollLeft = 0;
  $('soonBox').hidden = !soon.length;
  keyed($('soon'), soon, m => m.id, movieCard, fillMovieCard);

  const rest = todo.slice(1).filter(m => !showing(m.info)), genres = count(rest.flatMap(m => m.info?.genres || [])).slice(0, 8).map(g => g[0]);
  if (filter.genre && !genres.includes(filter.genre)) filter.genre = null;
  $('listBox').hidden = !rest.length;
  const chips = [['All', !filter.genre && !filter.short, () => { filter.genre = null; filter.short = false; }], ['Under 2h', filter.short, () => { filter.short = !filter.short; }],
    ...genres.map(g => [g, filter.genre === g, () => { filter.genre = filter.genre === g ? null : g; }])];
  keyed($('filters'), chips, c => c[0], () => el('button', { class: 'chip' }), (n, [text, on, run]) => { n.textContent = text; n.setAttribute('aria-pressed', on); n.onclick = () => { tick(); run(); render(); }; });
  $('filters').hidden = !genres.length;
  $('sortLabel').textContent = SORTS[prefs.sort] || SORTS.added;
  const shown = arrange(rest, { ...filter, sort: prefs.sort });
  keyed($('todo'), shown, m => m.id, movieCard, fillMovieCard);
  $('noneFit').hidden = shown.length > 0;

  $('noneSeen').hidden = seen.length > 0 || !ready;
  const months = [];
  for (const m of seen) {
    const d = new Date(m.watchedAt), none = !dated(m.watchedAt), k = none ? 'none' : d.getFullYear() + '-' + d.getMonth();
    if (months.at(-1)?.k !== k) months.push({ k, name: none ? 'No date' : format(d, { month: 'long', year: 'numeric' }), list: [] });
    months.at(-1).list.push(m);
  }
  keyed($('seen'), months, x => x.k, x => el('section', {}, el('div', { class: 'month' }, el('h2', { text: x.name }), el('span')), el('ul', { class: 'grid' })), (n, x) => {
    n.querySelector('.month span').textContent = plural(x.list.length, 'movie');
    keyed(n.lastChild, x.list, m => m.id, movieCard, fillMovieCard);
  });
  drawGoal();
  drawSets();
  drawFun();
  const past = lookBack(), review = past && watched(movies, past).length > 2;
  $('lookBack').hidden = !review;
  if (review && $('lookBack').dataset.y !== String(past)) { $('lookBack').dataset.y = past; $('lookBack').replaceChildren(el('span', {}, el('b', { text: 'Your ' + past + ' in movies' }), 'Your year in review is ready'), icon('play')); $('lookBack').onclick = () => openStory(past); }
  const ever = watched(movies).length > 0;
  $('statsCard').hidden = $('statsBtn').hidden = !ever;
  if (ever) {
    const y = statsYear(), s = stats(movies, y), when = y ? ' in ' + y : '';
    $('statsCard').replaceChildren(el('span', {}, el('b', { text: 'Your watch time' + when }), plural(s.total, 'movie') + (s.hours ? ', ' + plural(s.hours, 'hour') : '') + (s.average ? ', ' + s.average.toFixed(1) + '★ average' : '')), icon('next'));
    $('statsBtn').replaceChildren(el('i', { text: '🍿', 'aria-hidden': 'true' }), (s.hours ? plural(s.hours, 'hour') : plural(s.total, 'movie')) + when);
    $('statsBtn').setAttribute('aria-label', 'Your watch time' + when + ': ' + plural(s.total, 'movie') + ', ' + plural(s.hours, 'hour'));
    $('statsBtn').onclick = $('statsCard').onclick = () => openStats();
  }
  for (const n of document.querySelectorAll('[data-film]')) markQuick(n);
  for (const l of layers) l.update?.();
}

const pages = { list: $('page-list'), series: $('page-series'), discover: $('page-discover'), seen: $('page-seen') };
function show(name) {
  if (name === tab) return pages[tab].scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  tick();
  const at = Object.keys(pages);
  pages[tab].hidden = true;
  const from = at.indexOf(tab) < at.indexOf(name) ? 18 : -18;
  tab = name;
  pages[tab].hidden = false;
  move(pages[tab], [{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: 'none' }], 300).onfinish = e => e.target.cancel();
  $('glow').style.transform = `translateX(${at.indexOf(name) * 100}%)`;
  for (const b of document.querySelectorAll('[data-tab]')) if (b.dataset.tab === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  if (name === 'discover') discover();
  if (name === 'series') showHalf(half);
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => show(b.dataset.tab);
pages.list.onscroll = () => pages.list.classList.toggle('scrolled', pages.list.scrollTop > (upNext ? $('hero').offsetHeight - 30 : 60));
for (const p of [pages.series, pages.discover, pages.seen]) p.onscroll = () => p.classList.toggle('scrolled', p.scrollTop > 54);

/* ---------- discover ---------- */
const GENRES = ['Action', 'Comedy', 'Romance', 'Drama', 'Thriller', 'Horror', 'Sci-Fi', 'Fantasy', 'Animation', 'Family', 'Adventure', 'Crime', 'Mystery', 'History', 'Documentary'];
const ghosts = n => Array.from({ length: n }, () => el('li', { class: 'ghost' }));
const shelf = (title, kids, wide, all) => el('section', { class: 'shelf' }, title && el('h2', {}, title, all && el('button', { class: 'text-btn', text: 'See all', 'aria-label': 'See all: ' + title, onclick: all })), el('ul', { class: 'reel' + (wide ? ' wide' : '') }, ...kids));
function wideCard(f, show) {
  const pic = el('span', { class: 'pic' }), over = el('span', { class: 'over' }, el('b', { text: f.name }), [f.year, f.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · '));
  setPic(pic, f.back, f.name);
  pic.firstChild.remove();
  if (f.logo) { const l = el('img', { class: 'logo', alt: '' }); l.onload = () => { l.classList.add('on'); over.classList.add('haslogo'); }; l.onerror = () => l.remove(); l.src = f.logo; pic.append(l); }
  pic.append(over);
  const li = el('li', { class: 'card', [show ? 'data-show' : 'data-film']: f.id }, el('button', { class: 'tile', 'aria-label': f.name, onclick: () => show ? openShow(f) : openMovie({ film: f }, pic) }, pic), el('button', { class: 'quick', onclick: () => show ? quickShow(f) : quickAdd(f, pic) }, el('span', {}, icon('plus'))));
  if (show) markShow(li); else { hold(li.firstChild, () => movieMenu({ film: f }, pic)); markQuick(li); }
  return li;
}
const offline = retry => el('div', { class: 'note' }, 'Can’t reach the movie library. Check your internet.', el('br'), el('button', { class: 'btn', text: 'Try again', onclick: retry }));
// One Discover page: rows to look through, and a grid for each genre. Movies and series each have their own.
/* ---------- coming soon: both lists refresh themselves once a day, on the phone ---------- */
const COMING = 'https://popcorn.local/coming-';
const direct = (url, ms = 20000) => fetch(url, { signal: AbortSignal.timeout(ms) }).then(r => { if (!r.ok) throw Error('status ' + r.status); return r.json(); });
// Runs `fn` over a list, eight at a time. One that fails gives null.
async function each(list, fn) {
  const out = [], left = list.map((x, i) => [x, i]);
  await Promise.all(Array.from({ length: 8 }, async () => { for (let n; (n = left.shift());) out[n[1]] = await fn(n[0]).catch(() => null); }));
  return out;
}
const finders = {
  // Wikidata knows which films are on their way, the library knows their day. Films already on the list are checked again, as days move.
  async movie(old) {
    // Film project, film, animated film, computer-animated film, 3D film, live-action film. Three years ahead at most, and not out anywhere yet.
    const from = new Date(), to = new Date(); to.setFullYear(to.getFullYear() + 3);
    const ask = `SELECT ?id (MAX(?n) AS ?known) (MIN(?g) AS ?egypt) WHERE { VALUES ?k { wd:Q18011172 wd:Q11424 wd:Q202866 wd:Q29168811 wd:Q20650540 wd:Q229390 } ?f wdt:P577 ?d . hint:Prior hint:rangeSafe true . FILTER(?d > "${isoDay(from)}T00:00:00Z"^^xsd:dateTime && ?d < "${isoDay(to)}T00:00:00Z"^^xsd:dateTime) ?f wdt:P31 ?k ; wdt:P345 ?id ; wikibase:sitelinks ?n . FILTER(?n > 4) FILTER NOT EXISTS { ?f wdt:P577 ?e . FILTER(?e <= "${isoDay(from)}T00:00:00Z"^^xsd:dateTime) } OPTIONAL { ?f p:P577 ?s . ?s pq:P291 wd:Q79 ; ps:P577 ?g } } GROUP BY ?id ORDER BY DESC(?known) LIMIT 60`;
    const found = await direct('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(ask), 60000).then(d => d.results.bindings.map(b => [b.id.value, (b.egypt?.value || '').slice(0, 10)]).filter(b => /^tt\d+$/.test(b[0]))).catch(e => { console.error(e); return null; });
    // The day it opens in Egypt, for the few films where Wikidata has it. The others keep the library's day.
    const egypt = new Map(found || []);
    const got = await each([...new Set([...old.map(f => f.id), ...egypt.keys()])], async id => {
      const f = trim((await direct(`${INFO_API}/meta/movie/${id}.json`)).meta);
      return f && f.poster && { id, name: f.name, year: f.year, out: egypt.get(id) || f.out, egypt: !!egypt.get(id), poster: f.poster };
    });
    const now = new Map(got.filter(Boolean).map(f => [f.id, f]));
    // Without an answer about a film, what was known about it stays. Without any new answer, try again next time.
    return { list: [...old.map(f => now.get(f.id) || f), ...[...now.values()].filter(f => !old.some(o => o.id === f.id))], ok: !!found && now.size > 0 };
  },
  // Popular running series whose next season, or very first one, has a day.
  async series(old) {
    const pages = (await each([0, 50, 100, 150], n => direct(`${INFO_API}/catalog/series/top/skip=${n}.json`))).filter(Boolean);
    const ids = [...new Set([...old.map(f => f.id), ...pages.flatMap(d => d.metas || []).filter(m => m.status !== 'Ended').map(m => m.id)])];
    const got = await each(ids, async id => {
      const f = trimShow((await direct(`${INFO_API}/meta/series/${id}.json`)).meta), v = f?.eps.filter(v => v.e === 1 && v.at > Date.now()).sort((a, b) => a.at - b.at)[0];
      return { id, name: f?.name, year: f?.year, at: v?.at, out: v ? isoDay(v.at) : '', what: v && (v.s === 1 ? 'New' : 'Season ' + v.s), poster: f?.poster };
    });
    const now = new Map(got.filter(Boolean).map(f => [f.id, f]));
    return { list: [...old.filter(f => !now.has(f.id)), ...[...now.values()].filter(f => f.out && f.poster)], ok: pages.length > 0 && now.size > 0 };
  }
};
// Calls `show` with what is known now, and again once a refresh brought news.
async function coming(kind, show) {
  const box = await caches.open(DATA).catch(() => null), saved = await box?.match(COMING + kind).then(r => r?.json()).catch(() => null);
  const ahead = list => list.filter(f => f.at ? f.at > Date.now() : f.out ? daysTo(f.out) > 0 : f.year >= new Date().getFullYear()).sort((a, b) => (a.out || a.year + '-99').localeCompare(b.out || b.year + '-99'));
  const old = ahead(saved?.list || (await direct('coming.json').catch(() => ({})))[kind] || []);
  show(old);
  if (saved && Date.now() - saved.at < 864e5) return;
  const { list, ok } = await finders[kind](old);
  if (!ok && !list.length) return;
  const next = ahead(list);
  if (ok) await box?.put(COMING + kind, new Response(JSON.stringify({ at: Date.now(), list: next }))).catch(() => {});
  show(next);
}
// An episode comes out at one moment everywhere, so its day and hour are shown on this phone's clock.
const moment = t => format(new Date(t), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
function soonText(f) {
  const out = f.at ? isoDay(f.at) : f.out, n = out && daysTo(out), when = !out ? f.year : n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 60 ? 'In ' + n + ' days' : f.at ? '' : 'In ' + Math.round(n / 30.4) + ' months';
  return [[f.what, when].filter(Boolean).join(' · '), f.at ? moment(f.at) : out && day(new Date(out + 'T12:00').getTime()) + (f.egypt ? ', Egypt' : '')].filter(Boolean);
}

/* ---------- the other parts of a film: part 2 comes first in More like this ---------- */
const PARTS = 'https://popcorn.local/all-parts-';
async function findParts(film) {
  const box = await caches.open(DATA).catch(() => null), saved = await box?.match(PARTS + film.id).then(r => r?.json()).catch(() => null);
  if (saved && Date.now() - saved.at < 7 * 864e5) return saved.data;
  const me = `?f wdt:P345 "${film.id}" ; `, ask = `SELECT DISTINCT ?s ?id ?n WHERE { hint:Query hint:optimizer "None" . { ${me}wdt:P156 ?g . BIND(1 AS ?n) } UNION { ${me}wdt:P155 ?g } UNION { ${me}wdt:P179 ?s . ?g wdt:P179 ?s } ?g wdt:P345 ?id }`;
  const named = part(film.name), own = stem(film.name), url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(ask);
  const [rows, hits] = await Promise.all([
    // It is sometimes slow to answer: then it is asked once more.
    direct(url, 7000).catch(() => direct(url)).then(d => d.results.bindings.filter(b => /^tt\d+$/.test(b.id.value))).catch(e => { console.error(e); return null; }),
    searchFilms(own).catch(() => null)
  ]);
  const known = rows || [], next = known.filter(b => b.n).map(b => b.id.value);
  const sure = new Set([...known.filter(b => !b.s).map(b => b.id.value), ...ownSeries(known.filter(b => b.s).map(b => [b.s.value, b.id.value]), film.id)]);
  const maybe = (hits || []).filter(f => stem(f.name) === own && norm(f.name) !== norm(film.name)).map(f => f.id);
  const got = (await each([...new Set([...sure, ...maybe])], id => lookup(id, 72))).filter(Boolean), people = f => [...f.cast, ...f.director], mine = people(film);
  // Same title with another number or ending: only with someone from this film in it, as strangers use famous titles too. Shorts are left out.
  const good = got.filter(f => f.id !== film.id && !f.genres.includes('Short') && (wait(f) || !f.mins || f.mins > 44) && (sure.has(f.id) || people(f).some(n => mine.includes(n))));
  // The next number in the title wins, then what Wikidata says follows.
  const number = good.find(f => { const p = part(f.name); return p.base === named.base && p.n === named.n + 1; }), data = inOrder(film, good, number?.id || next.find(id => good.some(f => f.id === id)));
  if (rows && hits) await box?.put(PARTS + film.id, new Response(JSON.stringify({ at: Date.now(), data }))).catch(() => {});
  return data;
}

/* ---------- people: every film of an actor or a director ---------- */
const WIKI = 'https://query.wikidata.org/sparql?format=json&query=', PEOPLE = 'https://popcorn.local/person-';
const quoted = s => '"' + s.replace(/["\\\n]/g, ' ') + '"';
// Who it is comes from a film they are in, so two people with one name are not mixed up.
async function findPerson(name, filmId) {
  const box = await caches.open(DATA).catch(() => null), at = PEOPLE + filmId + '-' + encodeURIComponent(name), saved = await box?.match(at).then(r => r?.json()).catch(() => null);
  if (saved && Date.now() - saved.at < 7 * 864e5) return saved.data;
  const ask = `SELECT ?i (SAMPLE(?t) AS ?name) (MIN(?d) AS ?day) (MAX(?l) AS ?links) (GROUP_CONCAT(DISTINCT ?r) AS ?roles) (GROUP_CONCAT(DISTINCT ?k) AS ?kinds) (SAMPLE(?pic) AS ?photo) WHERE { hint:Query hint:optimizer "None" . ?x wdt:P345 ${quoted(filmId)} ; wdt:P57|wdt:P161|wdt:P725 ?p . ?p rdfs:label|skos:altLabel ?n . FILTER(STR(?n) = ${quoted(name)}) { ?m wdt:P57 ?p . BIND("d" AS ?r) } UNION { ?m wdt:P161|wdt:P725 ?p . BIND("a" AS ?r) } ?m wdt:P345 ?i ; wikibase:sitelinks ?l ; wdt:P31 ?kk . BIND(STRAFTER(STR(?kk), "entity/") AS ?k) OPTIONAL { ?m wdt:P577 ?d } OPTIONAL { ?m rdfs:label ?t . FILTER(LANG(?t) IN ("en", "mul")) } OPTIONAL { ?p wdt:P18 ?pic } } GROUP BY ?i`;
  const rows = await direct(WIKI + encodeURIComponent(ask), 9000).catch(() => direct(WIKI + encodeURIComponent(ask))).then(d => d.results.bindings).catch(e => { console.error(e); return null; });
  let list = works(rows || []).map(f => ({ ...f, poster: `https://images.metahub.space/poster/small/${f.id}/img` })), photo = rows?.find(b => b.photo)?.photo.value.replace(/^http:/, 'https:') || '';
  if (list.length < 2) {
    // Not known there: the library's own search, keeping only films that name this person.
    const hits = await searchFilms(name), got = (await each(hits.map(f => f.id), id => lookup(id, 72))).filter(f => f && !f.genres.includes('Short') && [...f.cast, ...f.director].includes(name));
    list = got.map(f => ({ ...f, later: !!wait(f) })); photo = '';
  }
  if (!rows && !list.length) throw Error('no answer');
  const data = { list: list.map(f => ({ about: '', mins: 0, genres: [], rating: 0, cast: [], director: [], trailer: null, awards: '', ...f })), photo: photo && photo + '?width=240' };
  if (rows && list.length) await box?.put(at, new Response(JSON.stringify({ at: Date.now(), data }))).catch(() => {});
  return data;
}
const haveSeen = f => !!byFilm(f.id)?.watchedAt;
// One bar piece for each film, or one long bar when there are many.
const bar = (done, all) => { const n = el('i', { class: 'steps' + (all > 12 ? ' long' : ''), 'aria-hidden': 'true' }); if (all > 12) n.append(el('u', { style: 'width:' + done / all * 100 + '%' })); else n.append(...Array.from({ length: all }, (_, i) => el('u', { class: i < done ? 'on' : null }))); return n; };
// Everything that is missing, added in one step and taken back in one step.
async function addAll(list) {
  const fresh = list.filter(f => !byFilm(f.id)).map((f, i) => ({ id: crypto.randomUUID(), title: f.name, watchedAt: null, photo: null, added: Date.now() - i, extra: { imdb: f.id }, info: f.mins && f.genres.length ? f : null, poster: f.poster, dirty: crypto.randomUUID() }));
  if (!fresh.length) return;
  tick();
  const all = fn => store('readwrite', s => fresh.map(m => s.put(fn(m))).at(-1)).then(saved);
  if (await guard(() => all(m => m))) toast(plural(fresh.length, 'movie') + ' added to My List', () => all(m => ({ id: m.id, deleted: true, dirty: crypto.randomUUID() })));
  fill();
}
const addButton = list => { const left = list.filter(f => !byFilm(f.id)); return left.length ? el('button', { class: 'btn wide', style: 'margin-bottom:18px', onclick: () => addAll(left) }, icon('plus'), left.length === list.length ? 'Add all ' + list.length + ' to My List' : left.length === 1 ? 'Add the missing one to My List' : 'Add the other ' + left.length + ' to My List') : null; };
function openPerson(name, filmId) {
  tick();
  openSheet(name, (box, close, l) => {
    let data = null, shape = null, whole = calm.matches;
    const face = el('span', { class: 'face', 'aria-hidden': 'true', text: name.split(/\s+/).map(w => w[0]).slice(0, 2).join('') });
    const load = () => {
      box.replaceChildren(el('div', { class: 'who' }, face, el('span', {}, el('b', { text: 'Finding the movies…' }))), el('div', { class: 'grid flat' }, ...Array.from({ length: 6 }, () => el('div', { class: 'card' }, el('span', { class: 'pic' })))));
      findPerson(name, filmId).then(d => {
        data = d;
        if (d.photo) { const i = el('img', { alt: '' }); i.onload = () => face.replaceChildren(i); i.src = d.photo; }
        draw();
      }).catch(e => { console.error(e); box.replaceChildren(offline(load)); });
    };
    const draw = () => {
      if (!data) return;
      const now = data.list.map(f => haveSeen(f) ? 2 : byFilm(f.id) ? 1 : 0).join('');
      if (now === shape) return;
      shape = now;
      if (!data.list.length) return box.replaceChildren(el('p', { class: 'soft', text: 'No other movies found for ' + name + '.' }));
      const out = data.list.filter(f => !f.later || haveSeen(f)), seen = out.filter(haveSeen), left = out.filter(f => !haveSeen(f)), later = data.list.filter(f => f.later && !haveSeen(f)).sort((a, b) => (a.out || '9').localeCompare(b.out || '9'));
      // The first screenful comes with the window, the rest a few at a time. Later changes are drawn whole, so the place in the list stays.
      const waiting = [];
      const grid = (head, list, note) => {
        if (!list.length) return [];
        const ul = el('ul', { class: 'grid flat' }), make = f => { const c = filmCard(f); if (note) c.querySelector('.sub').textContent = f.out ? day(new Date(f.out + 'T12:00').getTime()) : 'Not out yet'; return c; };
        const n = whole ? list.length : waiting.length ? 0 : 9;
        ul.append(...list.slice(0, n).map(make));
        for (const f of list.slice(n)) waiting.push(() => ul.append(make(f)));
        return [el('h3', { class: 'part', text: head }), ul];
      };
      box.replaceChildren(el('div', { class: 'who' }, face, el('span', {}, el('b', { text: 'You watched ' + seen.length + ' of ' + out.length }), bar(seen.length, out.length))),
        ...[addButton(out)].filter(Boolean), ...grid('Watched', seen), ...grid('Not watched yet', left), ...grid('Not out yet', later, true));
      whole = true;
      if (waiting.length) pause(450).then(() => drip(waiting, some => some.forEach(add => add()), 6, () => shape === now && box.isConnected));
    };
    load();
    return draw;
  }, { full: true });
}

/* ---------- collections: the films of one story, and how far you are ---------- */
const GROUPS = 'https://popcorn.local/groups';
let sets = [], setsKey = '', setsRun = null, setsWait = 0;
// For each saved film, the films of its own series. Only films not asked about in the last week are asked for.
async function groupsOf(ids) {
  const box = await caches.open(DATA).catch(() => null), known = await box?.match(GROUPS).then(r => r?.json()).catch(() => null) || {}, old = ids.filter(id => !(Date.now() - known[id]?.at < 7 * 864e5));
  for (let i = 0; i < old.length; i += 80) {
    const some = old.slice(i, i + 80), ask = `SELECT ?id ?s ?g WHERE { hint:Query hint:optimizer "None" . VALUES ?id { ${some.map(quoted).join(' ')} } ?f wdt:P345 ?id ; wdt:P179 ?s . ?m wdt:P179 ?s ; wdt:P345 ?g }`;
    const rows = (await direct(WIKI + encodeURIComponent(ask))).results.bindings;
    for (const id of some) known[id] = { at: Date.now(), ids: ownSeries(rows.filter(b => b.id?.value === id && /^tt\d+$/.test(b.g?.value)).map(b => [b.s.value, b.g.value]), id) };
  }
  if (old.length) await box?.put(GROUPS, new Response(JSON.stringify(known))).catch(() => {});
  return known;
}
async function findSets() {
  const mine = movies.filter(m => m.watchedAt && m.info && m.extra?.imdb), key = mine.map(m => m.extra.imdb).sort().join();
  if (key === setsKey || setsRun || filling || Date.now() < setsWait || !navigator.onLine) return;
  setsRun = (async () => {
    const groups = await groupsOf(mine.map(m => m.extra.imdb)), next = [], used = new Set();
    for (const m of mine) {
      const id = m.extra.imdb;
      if (used.has(id) || !groups[id].ids.length) continue;
      const parts = await findParts(m.info);
      if (!parts.length) continue;
      const list = byDay([m.info, ...parts]);
      for (const f of list) used.add(f.id);
      next.push({ id: list[0].id, name: setName(list), list });
    }
    sets = next; setsKey = key;
  })().catch(e => { console.error(e); setsWait = Date.now() + 6e5; }).finally(() => { setsRun = null; drawSets(); });
}
function drawSets() {
  findSets().catch(console.error);
  const box = $('sets'), all = sets.map(s => ({ ...s, done: s.list.filter(haveSeen).length })).filter(s => s.done), key = all.map(s => s.id + s.done + '/' + s.list.length).join();
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  // Unfinished ones first, the closest to done in front.
  all.sort((a, b) => (a.done === a.list.length) - (b.done === b.list.length) || b.done / b.list.length - a.done / a.list.length);
  box.replaceChildren(...all.length ? [shelf('Collections', all.map(s => el('li', {}, el('button', { class: 'saga', onclick: () => openSet(s.name, s.list) },
    el('span', { class: 'trio' }, ...s.list.slice(0, 3).map(f => picture(f.poster, f.name))), el('b', { text: s.name }), el('span', { class: 'sub', text: s.done === s.list.length ? 'All ' + s.done + ' watched' : s.done + ' of ' + s.list.length + ' watched' }), bar(s.done, s.list.length)))))] : []);
}
function openSet(name, list) {
  tick();
  openSheet(name, box => {
    const draw = () => {
      const done = list.filter(haveSeen).length, missing = addButton(list);
      box.replaceChildren(el('div', { class: 'who' }, el('span', {}, el('b', { text: done === list.length ? 'You watched them all' : done + ' of ' + list.length + ' watched' }), bar(done, list.length))), ...[missing].filter(Boolean),
        ...list.map(f => {
          const m = byFilm(f.id), pic = picture(m?.photo || f.poster, f.name), plus = m ? null : el('button', { class: 'quick', 'aria-label': 'Add ' + f.name + ' to My List', onclick: () => addFilm(f) }, el('span', {}, icon('plus')));
          return el('div', { class: 'hit', style: 'padding-inline:0' }, el('button', { class: 'tile', onclick: () => openMovie({ film: f }, pic) }, pic, el('span', {}, el('b', { text: f.name }), el('span', { class: 'sub', text: [planned(f) ? '' : f.year, m?.watchedAt ? (dated(m.watchedAt) ? 'Watched ' + day(m.watchedAt) : 'Watched') : wait(f) ? 'Not out yet' : m ? 'On My List' : 'Not watched yet'].filter(Boolean).join(' · ') }))), m?.watchedAt ? el('span', { class: 'seenmark', 'aria-hidden': 'true' }, icon('check')) : plus);
        }));
    };
    draw();
    return draw;
  });
}

// `section` is a page of its own behind the first chip, with one row of it among the others.
function library({ at, genres, more, list, has, own, card, wide, names, kind, section }) {
  const rows = $(at + 'Rows'), grid = $(at + 'Grid'), chips = $(at + 'Genres'), end = $(at + 'More');
  let shelves = null, shown = '', browsing = null, loadedAt = 0, moreSeen = null, page = 0, loading = false;
  const drawChips = () => keyed(chips, section ? [section.name, ...genres] : genres, g => g, g => el('button', { class: 'chip', text: g, onclick: () => browse(browsing === g ? null : g) }), (n, g) => n.setAttribute('aria-pressed', browsing === g));
  async function open() {
    drawChips();
    if (browsing || (shelves && Date.now() - loadedAt < 36e5)) return;
    loadedAt = Date.now();
    if (!shelves) rows.replaceChildren(shelf('', ghosts(2), true), shelf('Popular now', ghosts(5)));
    const y = new Date().getFullYear();
    const [top, fresh, before, best] = (await Promise.allSettled([list('top'), list('year', 'genre=' + y), list('year', 'genre=' + (y - 1)), list('imdbRating')])).map(r => r.value || []);
    if (!top.length && !best.length) { loadedAt = 0; if (!shelves) rows.replaceChildren(offline(open)); return; }
    shelves = true;
    // A year that has just begun has few films, so last year's fill the shelf up.
    const recent = [...fresh, ...before].slice(0, 20), liked = suggest(own(), [...top, ...recent, ...best]), cards = all => all.map(f => card(f));
    // The lists are fetched anew every 12 hours. The page is only drawn again when something changed, or a day has passed.
    const now = [isoDay(Date.now()), ...[top, recent, best, liked].map(l => l.map(f => f.id).join())].join('|');
    if (now === shown && rows.querySelector('.coming')) return;
    shown = now;
    if (!pages[tab].contains(rows)) await quiet(); else await pause(320);
    const soon = el('div', { class: 'coming' });
    coming(kind, all => {
      const at = soon.querySelector('.reel')?.scrollLeft || 0;
      const soonCard = f => { const c = card({ genres: [], rating: 0, ...f }); c.querySelector('.sub').replaceWith(...soonText(f).map(text => el('span', { class: 'sub', text }))); return c; };
      // The first ones now, the others a few at a time.
      const list = all.slice(0, 80), row = list.length && shelf('Coming soon', list.splice(0, at || calm.matches ? 80 : 8).map(soonCard)), reel = row && row.querySelector('.reel');
      soon.replaceChildren(...row ? [row] : []);
      if (at) reel.scrollLeft = at;
      (async () => { await pause(500); while (list.length && soon.contains(reel)) { reel.append(...list.splice(0, 6).map(soonCard)); await nextFrame(); } })();
    }).catch(e => console.error(e));
    // The best known first: the library's popular list, then the year's.
    const cinema = kind === 'movie' ? inTheaters([top, fresh, before]) : [];
    const head = [...top.slice(0, 20).filter(f => f.back && !has(f.id)), ...top].slice(0, 6);
    const local = section && await section.row(() => { browse(section.name); chips.scrollLeft = 0; more.scrollTo({ top: 0 }); }).catch(() => null);
    const parts = [
      () => shelf('', [...new Set(head)].map(f => wide(f)), true),
      cinema.length && (() => shelf('In theaters', cinema.map(theaterCard))),
      () => soon,
      liked.length > 3 && (() => shelf('Because of what you like', cards(liked))),
      top.length && (() => shelf('Popular now', cards(top.slice(0, 20)))),
      local && (() => local),
      recent.length && (() => shelf(names.fresh, cards(recent))),
      best.length && (() => shelf('Loved by everyone', cards(best.slice(0, 20))))
    ].filter(Boolean);
    // One row a frame, so the page keeps moving while it fills.
    const all = [];
    for (const make of parts) { all.push(make()); if (!calm.matches) await nextFrame(); }
    if (shown !== now) return;
    rows.replaceChildren(all[0]);
    for (const row of all.slice(1)) {
      if (!calm.matches) await nextFrame();
      if (shown !== now) return;
      const reel = row.querySelector('.reel'), rest = reel && !calm.matches ? [...reel.children].slice(4) : [];
      for (const n of rest) n.remove();
      rows.append(row);
      await drip(rest, some => reel.append(...some), 6, () => shown === now);
    }
  }
  async function browse(genre) {
    tick();
    browsing = genre;
    page = 0; loading = false;
    drawChips();
    const special = !!section && genre === section.name;
    rows.hidden = !!genre;
    grid.hidden = !genre || special;
    if (section) section.node.hidden = !special;
    moreSeen?.disconnect();
    if (special) return section.open();
    if (!genre) return open();
    grid.replaceChildren(...ghosts(12));
    await nextPage(genre);
    moreSeen = new IntersectionObserver(x => { if (x[0].isIntersecting) nextPage(genre); }, { root: more, rootMargin: '600px' });
    if (browsing === genre) moreSeen.observe(end);
  }
  async function nextPage(genre) {
    if (loading || browsing !== genre || page < 0) return;
    loading = true;
    const first = !page, id = n => n.dataset.film || n.dataset.show, skip = grid.querySelectorAll('.card').length;
    try {
      const got = await list('top', 'genre=' + genre + (first ? '' : '&skip=' + skip));
      if (browsing !== genre) return;
      if (first) grid.replaceChildren();
      const have = new Set([...grid.children].map(id)), add = got.filter(f => !have.has(f.id));
      const cards = [...add];
      grid.append(...cards.splice(0, calm.matches ? 99 : 12).map(f => card(f)));
      while (cards.length) { await nextFrame(); if (browsing !== genre) return; grid.append(...cards.splice(0, 8).map(f => card(f))); }
      page = add.length ? page + 1 : -1;
    } catch { if (browsing === genre && first) grid.replaceChildren(el('li', { style: 'grid-column:1/-1' }, offline(() => browse(genre)))); }
    finally { if (browsing === genre) loading = false; }
  }
  return open;
}
// Egyptian movies: rows that come with the app, by kind and by star. "See all" opens everything a star made.
const egyptian = {
  name: 'Egyptian', node: $('filmEgypt'),
  async rows() { const { rows, movies: all } = await listed('egypt'), by = new Map(all.map(r => [r[0], r])); return rows.map(([name, ids, person]) => ({ name, person, films: ids.map(id => by.get(id)).filter(Boolean).map(fromRow) })); },
  async row(all) { const [first] = await this.rows(); return shelf('Egyptian movies', first.films.slice(0, 15).map(f => filmCard(f)), false, all); },
  async open() {
    const { node } = this, n = calm.matches ? 99 : 4, on = () => !node.hidden;
    if (node.dataset.full) return;
    node.replaceChildren(shelf('', ghosts(5)), shelf('', ghosts(5)));
    try {
      const rows = await this.rows(), reels = [];
      node.replaceChildren();
      await drip(rows, some => node.append(...some.map(r => { const s = shelf(r.name, r.films.slice(0, n).map(f => filmCard(f)), false, r.person && (() => openPerson(r.person, r.films[0].id))); reels.push([s.lastChild, r.films.slice(n)]); return s; })), 2, on);
      for (const [reel, left] of reels) if (left.length) await drip(left, some => reel.append(...some.map(f => filmCard(f))), 5, on);
      if (on()) node.dataset.full = '1';
    } catch (e) { console.error(e); node.replaceChildren(offline(() => this.open())); }
  }
};
const discover = library({ section: egyptian, at: 'film', genres: GENRES, more: pages.discover, list: (id, opts) => catalog(id, opts), has: byFilm, own: () => movies, card: f => filmCard(f), wide: f => wideCard(f), names: { fresh: 'New movies' }, kind: 'movie' });

/* ---------- series: their own section, kept in their own database on this device ---------- */
let shows = [];
const openingShows = new Promise((ok, no) => {
  const q = indexedDB.open('popcorn-series', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('series', { keyPath: 'id' });
  q.onsuccess = () => ok(q.result);
  q.onerror = () => no(q.error);
});
async function showStore(mode, run) {
  const tx = (await openingShows).transaction('series', mode), q = run(tx.objectStore('series'));
  return new Promise((ok, no) => { tx.oncomplete = () => ok(q?.result); tx.onerror = tx.onabort = () => no(tx.error); });
}
async function readAllShows() { shows = await showStore('readonly', s => s.getAll()); drawShows(); }
const byShow = id => shows.find(x => x.id === id);
// Changes one series as it is right now. `fn` gives the new one, or null to remove it.
async function changeShow(id, fn) {
  await showStore('readwrite', s => { const q = s.get(id); q.onsuccess = () => { const next = fn(q.result); if (next) s.put(next); else if (next === null) s.delete(id); }; return q; });
  navigator.storage?.persist?.();
  await readAllShows();
}
const showLookup = (id, hours) => web(`/meta/series/${id}.json`, hours, d => { const f = trimShow(d.meta); if (!f) throw Error('no details'); return { ...f, id }; });
const showList = (opts = '', id = 'top') => web(`/catalog/series/${id}${opts && '/' + opts}.json`, 12, films);
// New episodes: a running series is looked up twice a day, an ended one every two weeks.
async function freshShows() {
  for (const x of shows) if (!x.info || Date.now() - x.at > (x.info.going ? 12 : 24 * 14) * 36e5) {
    try { const info = await showLookup(x.id, 6); await changeShow(x.id, now => now && { ...now, info, at: Date.now() }); } catch (e) { console.error(e); if (!navigator.onLine) return; }
  }
}
async function addShow(f) {
  if (byShow(f.id)) return;
  tick();
  if (!await guard(() => changeShow(f.id, now => now || { id: f.id, title: f.name, poster: f.poster, added: Date.now(), info: f.eps ? f : null, at: f.eps ? Date.now() : 0, done: {} }))) return;
  toast('Added to your series', () => changeShow(f.id, () => null));
  freshShows();
}
async function removeShow(id) { const was = byShow(id); if (await guard(() => changeShow(id, () => null))) toast('Removed ' + was.title, () => changeShow(id, () => was)); }
const epName = v => 'S' + v.s + ' E' + v.e;
const mark = (id, list, on) => guard(() => changeShow(id, x => { if (!x) return; const done = { ...x.done }; for (const v of list) if (on) done[key(v)] ||= Date.now(); else delete done[key(v)]; return { ...x, done }; }));
// Ticks one episode. When earlier ones aren't ticked, the message offers to tick those too.
async function tickEpisode(id, v) {
  const x = byShow(id), on = !x.done[key(v)], before = on ? x.info.eps.filter(o => (o.s < v.s || (o.s === v.s && o.e < v.e)) && !x.done[key(o)] && o.at && o.at <= Date.now()) : [];
  tick();
  if (!await mark(id, [v], on)) return;
  if (before.length) toast(epName(v) + ' watched. Tick the ' + before.length + ' before it?', () => mark(id, before, true), 'Yes');
  else if (on) toast(x.title + ' ' + epName(v) + ' watched', () => mark(id, [v], false));
}
// A season or the whole series at once, only what has aired. A series that isn't saved yet is added first.
async function markMany(f, list, on, what) {
  const was = byShow(f.id);
  tick();
  const ok = await guard(() => changeShow(f.id, x => {
    x ||= { id: f.id, title: f.name, poster: f.poster, added: Date.now(), info: f, at: Date.now(), done: {} };
    const done = { ...x.done };
    for (const v of list) if (on) done[key(v)] ||= Date.now(); else delete done[key(v)];
    return { ...x, done };
  }));
  if (ok) toast(what + (on ? ' marked as watched' : ' not watched any more'), () => changeShow(f.id, x => was ? x && { ...x, done: was.done } : null));
}
// Press and hold on a series.
function showMenu(id, pic) {
  const x = byShow(id), p = progress(x), aired = (x.info?.eps || []).filter(v => v.at && v.at <= Date.now());
  openMenu(pic, [...(p.next ? [{ label: 'Watched ' + epName(p.next), icon: 'check', run: () => tickEpisode(id, p.next) }, { label: 'Season ' + p.next.s + ' watched', icon: 'check', run: () => markMany(x.info, aired.filter(v => v.s === p.next.s), true, 'Season ' + p.next.s) }, { label: 'Whole series watched', icon: 'seen', run: () => markMany(x.info, aired, true, 'Whole series') }, { label: 'Watch next', icon: 'pin', run: () => pinShow(id) }] : []),
    { label: 'Remove', icon: 'trash', danger: true, run: () => removeShow(id) }], true);
}
const airs = t => { const n = daysTo(isoDay(t)); return n <= 0 ? 'Today' : n === 1 ? 'Tomorrow' : n < 60 ? 'In ' + n + ' days' : day(t); };
function showLine(x) {
  const p = progress(x);
  if (!x.info) return 'Getting the episodes…';
  if (p.kind === 'done') return 'Finished, ' + plural(p.count, 'episode');
  if (p.next) return epName(p.next) + (p.next.name ? ' · ' + p.next.name : '');
  return p.soon ? epName(p.soon) + ' · ' + airs(p.soon.at) : x.info.eps.length ? 'Waiting for news' : 'No episodes listed yet';
}
// A series as a picture: wide with its logo, or its poster. The line, the way bar and the tick sit on it.
function showTile(wide, big) {
  const pic = el('span', { class: 'pic', 'aria-hidden': 'true' });
  const n = el('div', { class: 'show art' + (wide ? ' wide-art' : '') + (big ? ' big-art' : '') }, el('button', { class: 'tile' }, pic, el('span', { class: 'shade' }), el('span', { class: 'on-art' }, el('b'), el('span', { class: 'sub' }), el('i', { class: 'way' }, el('i')))), el('button', { class: big ? 'btn white' : 'quick' }));
  n.wide = wide; n.big = big;
  hold(n.firstChild, () => showMenu(n.show, pic));
  return n;
}
function fillShowTile(n, x) {
  const p = progress(x), [tile, go] = n.children, on = tile.lastChild, name = on.querySelector('b'), line = on.querySelector('.sub'), way = on.querySelector('.way'), f = x.info;
  n.show = x.id;
  setPic(tile.firstChild, n.wide ? f?.back : bigger(f?.poster || x.poster), x.title);
  name.textContent = x.title;
  line.textContent = n.wide || !f ? showLine(x) : p.kind === 'done' ? plural(p.count, 'episode') : p.soon ? airs(p.soon.at) : 'No day yet';
  if (n.big && f?.logo && n.logo !== f.logo) { n.logo = f.logo; const l = el('img', { class: 'logo', alt: '' }); l.onload = () => { n.querySelector('.on-art .logo')?.remove(); n.classList.add('haslogo'); name.before(l); }; l.src = f.logo; }
  way.hidden = p.kind !== 'watch'; way.firstChild.style.width = (p.aired ? p.count / p.aired * 100 : 0) + '%';
  tile.setAttribute('aria-label', x.title + ', ' + showLine(x)); tile.onclick = () => openShow({ id: x.id });
  go.hidden = !p.next;
  if (p.next) { go.replaceChildren(...(n.big ? [icon('check'), 'Watched ' + epName(p.next)] : [el('span', {}, icon('check'))])); go.setAttribute('aria-label', 'Mark ' + x.title + ' ' + epName(p.next) + ' watched'); go.onclick = () => tickEpisode(x.id, p.next); }
}
function drawShows() {
  const last = x => Math.max(x.added, x.pin || 0, ...Object.values(x.done)), all = shows.map(x => [x, progress(x)]), of = kind => all.filter(a => a[1].kind === kind).map(a => a[0]);
  const sets = [['watch', 'Watch next', of('watch').sort((a, b) => last(b) - last(a))], ['wait', 'New episodes coming', of('wait').sort((a, b) => (progress(a).soon?.at || 1e15) - (progress(b).soon?.at || 1e15))], ['done', 'Finished', of('done').sort((a, b) => last(b) - last(a))]].filter(s => s[2].length);
  // The series watched last is the big picture; the others to watch follow in a row under it.
  const choice = sets[0]?.[0] === 'watch' ? sets.shift()[2] : [], [now, ...others] = choice;
  if (others.length) sets.unshift(['watch', 'Watch next', others]);
  if (now) sets.unshift(['hero', '', [now]]);
  keyed($('shows'), sets, s => s[0], s => el('section', { class: 'set ' + s[0] }, s[1] ? el('div', { class: 'month' }, el('h2', { text: s[1] }), el('span')) : '', el('div', { class: 'set-in' })),
    (n, s) => { if (s[1]) n.querySelector('.month span').textContent = s[2].length; keyed(n.lastChild, s[2], x => x.id, () => showTile(s[0] === 'hero' || s[0] === 'watch', s[0] === 'hero'), fillShowTile);
      if (s[0] !== 'hero') return;
      const tile = n.lastChild.firstChild, swap = tile.querySelector('.swap') || tile.appendChild(el('button', { class: 'swap', 'aria-label': 'Change what’s up next' }, 'Change', icon('swap')));
      swap.hidden = !others.length; swap.onclick = () => chooseNext(choice.map(x => ({ id: x.id, title: x.title, pic: x.info?.poster || x.poster, line: showLine(x) })), pinShow); });
  $('noShows').hidden = shows.length > 0;
  const eps = all.reduce((n, a) => n + a[1].count, 0), hours = Math.round(all.reduce((n, a) => n + a[1].count * (a[0].info?.mins || 0), 0) / 60);
  $('showTotal').hidden = !eps;
  $('showTotal').textContent = plural(eps, 'episode') + ' watched' + (hours ? ', ' + plural(hours, 'hour') : '');
  for (const n of document.querySelectorAll('[data-show]')) markShow(n);
  for (const l of layers) l.showUpdate?.();
}
function markShow(n) {
  const has = !!byShow(n.dataset.show), b = n.querySelector('.quick');
  b.classList.toggle('in', has);
  b.setAttribute('aria-label', has ? 'In your series' : 'Add to your series');
  b.firstChild.replaceChildren(icon(has ? 'check' : 'plus'));
}
function showCard(f) {
  const li = el('li', { class: 'card', 'data-show': f.id }, el('button', { class: 'tile', onclick: () => openShow(f) }, picture(f.poster, f.name), el('span', { class: 'cap', text: f.name }), el('span', { class: 'sub', text: [f.year, f.rating ? '★ ' + f.rating.toFixed(1) : ''].filter(Boolean).join(' · ') })),
    el('button', { class: 'quick', onclick: () => quickShow(f) }, el('span')));
  markShow(li);
  return li;
}
const quickShow = f => byShow(f.id) ? openShow(f) : addShow(f);
const discoverShows = library({ at: 'show', genres: [...GENRES, 'Reality-TV'], more: pages.series, list: (id, opts) => showList(opts, id), has: byShow, own: () => shows.map(x => ({ title: x.title, extra: { imdb: x.id }, info: x.info })), card: showCard, wide: f => wideCard(f, true), names: { fresh: 'New series' }, kind: 'series' });
// The two halves of the Series page. Each keeps its own place when going back and forth.
let half = 'mine';
const places = { mine: 0, find: 0 };
function showHalf(name) {
  const go = name !== half;
  if (go) { tick(); places[half] = pages.series.scrollTop; }
  half = name;
  $('seriesMine').hidden = name !== 'mine'; $('seriesFind').hidden = name !== 'find';
  $('halves').dataset.at = name;
  for (const b of $('halves').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.half === name);
  if (name === 'find') discoverShows();
  if (go) { pages.series.scrollTop = places[name]; move($(name === 'find' ? 'seriesFind' : 'seriesMine'), [{ opacity: 0, transform: `translateX(${name === 'find' ? 18 : -18}px)` }, { opacity: 1, transform: 'none' }], 300).onfinish = e => e.target.cancel(); }
}
for (const b of document.querySelectorAll('[data-half]')) b.onclick = () => showHalf(b.dataset.half);
$('showBrowse').onclick = () => showHalf('find');
const whereLink = title => el('a', { href: 'https://www.justwatch.com/eg/search?q=' + encodeURIComponent(title), target: '_blank', rel: 'noopener' }, el('i', {}, icon('tv')), 'Where to watch');
function openShow(f) {
  let info = null, season = 0, failed = false;
  const l = openSheet(byShow(f.id)?.title || f.name, box => {
    const draw = () => {
      const x = byShow(f.id), d = x?.info || info, p = progress({ info: d, done: x?.done }), at = box.scrollTop, chipsAt = box.querySelector('.chips')?.scrollLeft || 0;
      if (!d) return box.replaceChildren(failed ? offline(load) : el('p', { class: 'soft', text: 'Getting the episodes…' }));
      const seasons = [...new Set(d.eps.map(v => v.s))];
      season ||= p.next?.s || p.soon?.s || seasons.at(-1) || 0;
      const list = d.eps.filter(v => v.s === season), aired = list.filter(v => v.at && v.at <= Date.now()), all = aired.length > 0 && aired.every(v => x?.done[key(v)]);
      const airedAll = d.eps.filter(v => v.at && v.at <= Date.now()), whole = airedAll.length > 0 && airedAll.every(v => x?.done[key(v)]);
      const wide = d.back ? el('div', { class: 'pic show-pic' }, Object.assign(el('img', { alt: '', src: d.back }), { onload() { this.classList.add('on'); }, onerror() { this.parentNode?.remove(); } })) : '';
      box.replaceChildren(wide, el('p', { class: 'meta' }, d.rating ? el('span', { class: 'gold', text: '★ ' + d.rating.toFixed(1) + ' · ' }) : null, [d.years, plural(seasons.length, 'season'), d.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ')),
        !x ? el('button', { class: 'btn white wide', onclick: () => addShow(d) }, icon('plus'), 'Add to my series')
          : p.next ? el('button', { class: 'btn white wide next-ep', onclick: () => tickEpisode(f.id, p.next) }, icon('check'), 'Watched ' + epName(p.next))
          : el('div', { class: 'box mine', style: 'margin-top:0' }, el('b', { class: 'days', text: p.soon ? airs(p.soon.at) : d.going ? 'You’re up to date' : 'Finished' }), el('p', { class: 'soft', text: p.soon ? epName(p.soon) + ' comes out ' + moment(p.soon.at) : d.going ? 'No day yet for the next episode' : plural(p.count, 'episode') + ' watched' })),
        el('div', { class: 'circ' },
          d.trailer && el('button', { onclick: () => openTrailer(d.name, d.trailer) }, el('i', {}, icon('play')), 'Trailer'), whereLink(d.name),
          el('button', { onclick: () => share({ title: d.name, year: d.year, imdb: d.id }) }, el('i', {}, icon('share')), 'Share')),
        x ? el('div', { class: 'way-row' }, el('i', { class: 'way' }, el('i', { style: 'width:' + (p.aired ? p.count / p.aired * 100 : 0) + '%' })), el('span', { class: 'soft', text: p.count + ' of ' + p.aired })) : '',
        seasons.length > 1 ? el('div', { class: 'chips', style: 'margin:0 -20px;padding-inline:20px' }, ...seasons.map(s => el('button', { class: 'chip', text: 'Season ' + s, 'aria-pressed': s === season, onclick: () => { tick(); season = s; draw(); } }))) : '',
        airedAll.length ? el('div', { class: 'acts marks' },
          seasons.length > 1 && aired.length ? el('button', { class: 'btn' + (all ? ' on' : ''), 'aria-pressed': all, onclick: () => markMany(d, aired, !all, 'Season ' + season) }, all && icon('check'), all ? 'Season ' + season + ' watched' : 'Mark season ' + season) : '',
          el('button', { class: 'btn' + (whole ? ' on' : ''), 'aria-pressed': whole, onclick: () => markMany(d, airedAll, !whole, 'Whole series') }, whole && icon('check'), whole ? 'All watched' : 'Mark whole series')) : '',
        list.length ? el('div', { class: 'group' }, ...list.map(v => { const has = !!x?.done[key(v)], out = v.at && v.at <= Date.now();
          return el('button', { class: 'line ep' + (has ? ' in' : ''), disabled: !x || (!out && !has), 'aria-pressed': has, onclick: () => tickEpisode(f.id, v) }, el('span', {}, v.e + '. ' + (v.name || 'Episode ' + v.e), el('small', { text: v.at ? (out ? day(v.at) : airs(v.at) + (v.at - Date.now() < 60 * 864e5 ? ' · ' + moment(v.at) : '')) : 'No day yet' })), el('i', { class: 'dot' }, has ? icon('check') : '')); })) : el('p', { class: 'soft', text: 'No episodes listed yet.' }),
        d.about ? el('p', { class: 'about', text: d.about }) : '',
        x ? el('button', { class: 'text-btn danger', style: 'margin-top:10px', text: 'Remove from my series', onclick: () => { l.close(); removeShow(f.id); } }) : '');
      box.scrollTop = at;
      const c = box.querySelector('.chips'), on = c?.querySelector('[aria-pressed=true]');
      if (c) { c.scrollLeft = chipsAt; if (on.offsetLeft + on.offsetWidth > c.scrollLeft + c.clientWidth || on.offsetLeft < c.scrollLeft) c.scrollLeft = on.offsetLeft - 20; }
    };
    const load = async () => { failed = false; try { info = await showLookup(f.id, 12); } catch { failed = true; } if (layers.includes(l)) draw(); };
    setTimeout(() => { l.showUpdate = draw; if (!byShow(f.id)?.info) load(); });
    draw();
  }, { full: true });
}

/* ---------- layers: everything that opens on top. Only the top one can be used. ---------- */
const layers = [];
function pushLayer(node, layer) {
  const before = document.activeElement;
  const l = { node, before, ...layer };
  (layers.at(-1)?.node || $('app')).setAttribute('aria-hidden', 'true');
  layers.push(l);
  $('layers').append(node);
  return l;
}
// Once a layer covers the whole screen, what is under it isn't drawn: less work for the phone, and nothing can show through.
function cover(l, on = true) {
  const i = layers.indexOf(l);
  if (i < 0 || (on && l.node.lastElementChild.offsetWidth < innerWidth)) return;
  (layers[i - 1]?.node || $('app')).style.opacity = on ? 0 : '';
}
function dropLayer(l) {
  const i = layers.indexOf(l);
  if (i < 0) return;
  cover(l, false);
  layers.splice(i, 1);
  if (l.node.firstChild.className === 'scrim') l.node.firstChild.style.pointerEvents = 'none';
  (layers.at(-1)?.node || $('app')).removeAttribute('aria-hidden');
  layers.at(-1)?.again?.();
  if (l.before?.isConnected && l.before !== document.body) l.before.focus({ preventScroll: true });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape') layers.at(-1)?.close(); });
// What is under the top layer can't be tapped or reached with the keyboard. (`inert` does the same, but restyles the whole page at the very moment a window starts to move.)
const under = n => { const top = layers.at(-1)?.node; return top ? !top.contains(n) && ($('app').contains(n) || $('layers').contains(n)) : $('layers').contains(n); };
for (const n of ['click', 'touchstart', 'pointerdown', 'contextmenu']) document.addEventListener(n, e => { if (under(e.target)) { e.stopPropagation(); if (n === 'click') e.preventDefault(); } }, { capture: true, passive: n === 'touchstart' });
document.addEventListener('focusin', e => { if (layers.length && under(e.target)) layers.at(-1).node.querySelector('[tabindex="-1"],button,input')?.focus({ preventScroll: true }); });

/* Follows a finger that pulls a layer away: down from the top of its content, or in from the left edge. */
function pull(node, { scroller, side, onMove, onEnd }) {
  let x0, y0, mode, top, edge, last, speed;
  node.addEventListener('touchstart', e => {
    mode = e.touches.length > 1 || e.target.closest('.rate,input,textarea,.reel,.spin') && !(side && e.touches[0].clientX < 26) ? 'no' : null;
    ({ clientX: x0, clientY: y0 } = e.touches[0]);
    const inner = scroller();
    top = !inner.contains(e.target) || inner.scrollTop <= 0;
    edge = side && x0 - node.getBoundingClientRect().left < 26;
    last = [x0, y0, e.timeStamp]; speed = 0;
  }, { passive: true });
  node.addEventListener('touchmove', e => {
    if (mode === 'no') return;
    const { clientX, clientY } = e.touches[0], dx = clientX - x0, dy = clientY - y0;
    if (!mode) {
      if (Math.hypot(dx, dy) < 7) { if (((top && dy > 0) || edge) && e.cancelable) e.preventDefault(); return; }
      mode = edge && dx > Math.abs(dy) ? 'x' : top && dy > Math.abs(dx) ? 'y' : 'no';
      if (mode === 'no') return;
    }
    if (e.cancelable) e.preventDefault();
    const now = mode === 'x' ? clientX - last[0] : clientY - last[1];
    speed = now / Math.max(1, e.timeStamp - last[2]);
    last = [clientX, clientY, e.timeStamp];
    onMove(Math.max(0, mode === 'x' ? dx : dy), dx, dy, mode);
  }, { passive: false });
  const end = e => {
    if (mode !== 'x' && mode !== 'y') return;
    const far = Math.max(0, mode === 'x' ? last[0] - x0 : last[1] - y0);
    mode = 'no';
    onEnd(e.type === 'touchend' && (far > 110 || (far > 24 && speed > .45)));
  };
  node.addEventListener('touchend', end);
  node.addEventListener('touchcancel', end);
}

/* ---------- press and hold ---------- */
function hold(node, run) {
  let timer, at, held = false;
  const stop = () => clearTimeout(timer);
  node.addEventListener('touchstart', e => {
    held = false;
    if (e.touches.length > 1) return stop();
    at = e.touches[0];
    timer = setTimeout(() => { held = true; tick(); run(); }, 420);
  }, { passive: true });
  node.addEventListener('touchmove', e => { const t = e.touches[0]; if (Math.hypot(t.clientX - at.clientX, t.clientY - at.clientY) > 9) stop(); }, { passive: true });
  node.addEventListener('touchend', e => { stop(); if (held && e.cancelable) e.preventDefault(); });   // no tap after a hold
  node.addEventListener('touchcancel', stop);
  node.addEventListener('contextmenu', e => { e.preventDefault(); if (e.pointerType === 'mouse' || !('ontouchstart' in window)) run(); });
}
function openMenu(from, items, lift) {
  const r = from.getBoundingClientRect(), W = innerWidth, H = innerHeight, menu = el('div', { class: 'menu glass', role: 'menu' }), high = items.length * 46 + 12;
  const node = el('div', { class: 'layer ctx' }, el('div', { class: 'scrim' }), menu);
  let box = r, clone;
  if (lift) {
    const w = Math.min(190, r.width * 1.35), h = w * r.height / r.width, top = Math.min(Math.max(70, r.top - (h - r.height) / 2), Math.max(70, H - high - h - 40));
    const left = Math.min(Math.max(18, r.left - (w - r.width) / 2), W - w - 18);
    box = { left, top, width: w, height: h, right: left + w, bottom: top + h };
    clone = el('div', { class: 'lift', style: `left:${left}px;top:${top}px;width:${w}px;height:${h}px` }, from.cloneNode(true));
    clone.firstChild.style.cssText += ';height:100%;aspect-ratio:auto';
    node.append(clone);
    from.style.visibility = 'hidden';
    move(clone, [{ transform: `translate(${r.left - left}px,${r.top - top}px) scale(${r.width / w})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], 380);
  }
  const below = box.bottom + 12 + high < H - 10, x = Math.min(Math.max(14, box.left + box.width / 2 < W / 2 ? box.left : box.right - 250), W - 264);
  menu.style.left = x + 'px';
  menu.style.top = (below ? box.bottom + 12 : Math.max(14, box.top - high - 12)) + 'px';
  menu.style.transformOrigin = (box.left + box.width / 2 < W / 2 ? 'left' : 'right') + (below ? ' top' : ' bottom');
  move(node.firstChild, [{ opacity: 0 }, { opacity: 1 }], 220);
  move(menu, [{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], 340);
  const l = pushLayer(node, { close: done });
  function done() {
    if (!layers.includes(l)) return;
    dropLayer(l);
    move(menu, [{ opacity: 0, transform: 'scale(.8)' }], 180);
    if (clone) { const now = from.getBoundingClientRect(); move(clone, [{ transform: `translate(${now.left - box.left}px,${now.top - box.top}px) scale(${now.width / box.width || 1})`, transformOrigin: '0 0' }], 240); }
    move(node.firstChild, [{ opacity: 0 }], 240).onfinish = () => { from.style.visibility = ''; node.remove(); };
  }
  node.firstChild.onclick = done;
  for (const it of items) menu.append(el('button', { role: 'menuitem', class: it.danger ? 'danger' : null, onclick: () => { done(); it.run(); } }, el('span', { text: it.label }), icon(it.on ? 'check' : it.icon)));
  if (items.length && matchMedia('(hover:hover)').matches) menu.firstChild.focus({ preventScroll: true });
}
function movieMenu(x, pic) {
  const v = view(x);
  if (!v) return;
  const items = [];
  if (!v.m) items.push({ label: 'Add to My List', icon: 'plus', run: () => addFilm(v.f) }, { label: 'I’ve watched it', icon: 'seen', run: () => askAdd(v.f) });
  else if (v.watchedAt) items.push({ label: 'Watched it again', icon: 'again', run: () => askAgain(v.id) }, { label: 'Watch again later', icon: 'back', run: () => watchLater(v.id) });
  else items.push({ label: 'Mark watched', icon: 'check', run: () => askWatched(v.id) }, ...(wait(v.f) ? [] : [{ label: 'Watch next', icon: 'pin', run: () => pin(v.id) }]));
  items.push({ label: 'Share', icon: 'share', run: () => share(v) });
  if (v.m) items.push({ label: 'Remove', icon: 'trash', danger: true, run: () => removeMovie(v.id) });
  openMenu(pic, items, true);
}

/* ---------- sheets ---------- */
function openSheet(title, fillIn, { full, onclose } = {}) {
  const scrim = el('div', { class: 'scrim' }), scroll = el('div', { class: 'scroll' });
  const x = el('button', { class: 'round', 'aria-label': 'Close' }, icon('close'));
  const panel = el('div', { class: 'sheet' + (full ? ' full' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }, el('div', { class: 'grab' }), el('div', { class: 'title' }, el('h2', { text: title }), x), scroll);
  const node = el('div', { class: 'layer' }, scrim, panel), l = pushLayer(node, { close });
  let shift = 0;
  function close() {
    if (!layers.includes(l)) return;
    document.activeElement?.blur?.();
    dropLayer(l);
    if (!layers.length) $('app').classList.remove('behind');
    onclose?.();
    panel.getAnimations().forEach(a => a.cancel());
    move(scrim, [{ opacity: 0 }], 260);
    move(panel, [{ transform: `translateY(${shift}px)` }, { transform: 'translateY(105%)' }], 300, 'cubic-bezier(.4,0,.7,.4)').onfinish = () => node.remove();
  }
  l.update = fillIn(scroll, close, l) || null;
  if (layers.length === 1) $('app').classList.add('behind');
  move(scrim, [{ opacity: 0 }, { opacity: 1 }], 300).onfinish = e => e.target.cancel();
  move(panel, [{ transform: 'translateY(100%)' }, { transform: 'none' }], 460).onfinish = e => e.target.cancel();
  panel.focus({ preventScroll: true });
  scrim.onclick = x.onclick = close;
  pull(panel, {
    scroller: () => scroll,
    onMove: d => { shift = d; panel.style.transform = `translateY(${d}px)`; scrim.style.opacity = Math.max(.2, 1 - d / 600); },
    onEnd: go => { if (go) return close(); scrim.style.opacity = ''; panel.style.transform = ''; move(panel, [{ transform: `translateY(${shift}px)` }, { transform: 'none' }], 380).onfinish = e => e.target.cancel(); shift = 0; }
  });
  return l;
}

/* ---------- star rating: tap or slide, half stars count ---------- */
function rater(value, save) {
  const strip = el('span', { class: 'stars', style: '--v:' + value });
  const box = el('div', { class: 'rate', role: 'slider', tabindex: '0', 'aria-label': 'Your rating', 'aria-valuemin': '0', 'aria-valuemax': '5', 'aria-valuenow': value, 'aria-valuetext': value ? value + ' stars' : 'Not rated' }, strip);
  let now = value, down = null;
  const set = v => { if (v === now) return; now = v; tick(); strip.style.setProperty('--v', v); box.setAttribute('aria-valuenow', v); box.setAttribute('aria-valuetext', v + ' stars'); };
  const from = e => { const r = strip.getBoundingClientRect(); return Math.min(5, Math.max(.5, Math.ceil((e.clientX - r.left) / r.width * 10) / 2)); };
  box.onpointerdown = e => { down = now; box.setPointerCapture(e.pointerId); set(from(e)); };
  box.onpointermove = e => { if (down !== null) set(from(e)); };
  box.onpointerup = () => { if (down !== null) { down = null; save(now); } };
  box.onpointercancel = () => { if (down !== null) { set(down); down = null; } };
  box.onkeydown = e => { const d = { ArrowRight: .5, ArrowUp: .5, ArrowLeft: -.5, ArrowDown: -.5 }[e.key]; if (d) { e.preventDefault(); set(Math.min(5, Math.max(.5, now + d))); save(now); } };
  box.show = v => { if (down === null && v !== now) { now = v; strip.style.setProperty('--v', v); } };
  return box;
}

/* ---------- the movie page ---------- */
function openMovie(x, source) {
  const first = view(x);
  if (!first) return;
  const scroll = el('div', { class: 'scroll' }), scrim = el('div', { class: 'scrim' });
  const back = el('button', { class: 'glass round top-x l', 'aria-label': 'Close' }, icon('close')), more = el('button', { class: 'glass round top-x r', 'aria-label': 'More' }, icon('more'));
  const panel = el('div', { class: 'detail', role: 'dialog', 'aria-modal': 'true', 'aria-label': first.title, tabindex: '-1' }, scroll, el('i', { class: 'veil', 'aria-hidden': 'true' }), back, more);
  scroll.onscroll = () => panel.classList.toggle('scrolled', scroll.scrollTop > panel.offsetWidth * .9);
  const node = el('div', { class: 'layer' }, scrim, panel);
  const poster = el('div', { class: 'poster' }), info = el('div', { class: 'info' }), pic = el('span', { class: 'pic' });
  poster.append(pic);
  scroll.append(poster, info);
  const l = pushLayer(node, { close, update: draw });
  let details = first.f, gone = false, shape = '', shelfDone = false, still = null, wordsTurn = 0;

  // Parts are only rebuilt when something in them changed, so typing a note or sliding stars is never interrupted.
  const head = el('div'), acts = el('div'), count = el('div'), mine = el('div'), text = el('div'), story = el('div'), like = el('div');
  info.append(head, acts, count, mine, story, text, like);
  function now() { const v = view(x) || (details ? view({ film: details }) : null); if (v && !v.f) v.f = details; if (v && v.f && details?.id === v.f.id && !v.f.about) v.f = details; return v; }
  function draw() {
    const v = now();
    if (!v || gone) return;
    const f = v.f, state = JSON.stringify([v.title, v.photo?.length, f, v.id, v.watchedAt, { ...v.extra, rating: 0, note: 0 }]);
    mine.rate?.show(v.extra.rating || 0);
    story.draw?.();
    if (state === shape) return;
    shape = state;
    const src = v.photo;
    if (!pic.dataset.for || v.m?.photo) setPic(pic, src, v.title);
    const large = !v.m?.photo && bigger(f?.poster);
    if (large && pic.dataset.large !== large) {
      pic.dataset.large = large;
      const i = el('img', { alt: '' }); i.onload = () => i.classList.add('on'); i.onerror = () => i.remove(); i.src = large; pic.append(i);
    }
    if (src && !scroll.querySelector('.amb')) { const a = el('img', { class: 'amb', alt: '' }); a.onerror = () => a.remove(); a.src = inApp(src); poster.after(a); }

    // The first time, the poster starts to move at once and the words below it follow in the next two frames, before they fade in.
    const top = () => {
      const name = el('h2', { class: 'name', text: v.title });
      const bits = [f?.year, length(f?.mins), f?.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
      const meta = el('p', { class: 'meta' }, f?.rating ? el('span', { class: 'gold', text: '★ ' + f.rating.toFixed(1) + (bits ? ' · ' : '') }) : null, bits);
      head.replaceChildren(name, meta);
      if (f?.logo && themeNow() !== 'daylight' && norm(f.name) === norm(v.title)) {
        // Film logos are mostly white, so the light theme keeps the written title.
        const logo = el('img', { class: 'logo', alt: v.title });
        logo.onload = () => name.replaceWith(logo);
        logo.src = f.logo;
      }

      count.replaceChildren(...(wait(f) ? [el('div', { class: 'box mine' }, el('h3', { text: 'Coming soon' }), el('b', { class: 'days', text: until(f) }), f.out ? el('p', { class: 'soft', text: dayOf(f.out) + '. Cinemas in Egypt can have another day.' }) : el('p', { class: 'soft', text: 'The day isn’t known yet.' }))] : []));

      const big = (cls, ic, label, run) => el('button', { class: 'btn ' + cls, onclick: run }, icon(ic), label);
      const main = !v.m ? [big('white', 'plus', 'My List', () => addFilm(now().f)), big('glass', 'check', 'Watched', () => askAdd(now().f))]
        : v.watchedAt ? [big('white', 'again', 'Watched again', () => askAgain(v.id)), big('glass', 'back', 'Watch later', () => watchLater(v.id))]
        : [big(wait(f) ? 'glass' : 'white', 'check', 'Mark watched', () => askWatched(v.id))];
      const circle = (ic, label, run, on) => el('button', { onclick: run, class: on ? 'on' : null }, el('i', {}, icon(ic)), label);
      const nextUp = upNext?.id === v.id;
      acts.replaceChildren(el('div', { class: 'acts' }, ...main), el('div', { class: 'circ' },
        f?.trailer && circle('play', 'Trailer', () => openTrailer(v.title, f.trailer)),
        v.m && !v.watchedAt && !wait(f) && circle('pin', nextUp ? 'Up next' : 'Watch next', () => nextUp ? tick() : pin(v.id), nextUp),
        whereLink(v.title),
        circle('share', 'Share', () => share(now()))));
    };
    const below = () => {
      drawMine(v);
      const people = all => all?.length ? all.map(n => el('button', { class: 'name-link', text: n, onclick: () => openPerson(n, f.id) })) : null;
      const facts = [['Director', people(f?.director)], ['Cast', people(f?.cast.slice(0, 8))], ['Genres', f?.genres.join(', ')], ['Awards', f?.awards]].filter(r => r[1]);
      text.replaceChildren(...[f?.about && el('p', { class: 'about', text: f.about }), facts.length && el('dl', { class: 'facts' }, ...facts.map(([a, b]) => el('div', {}, el('dt', { text: a }), Array.isArray(b) ? el('dd', { class: 'people' }, ...b) : el('dd', { text: b }))))].filter(Boolean));
    };
    const turn = ++wordsTurn, mineNow = () => turn === wordsTurn;
    if (turn > 1 || calm.matches) { top(); below(); } else nextFrame().then(() => { if (mineNow()) top(); return nextFrame(); }).then(() => { if (mineNow()) below(); });
  }
  function drawMine(v) {
    const kind = v.m ? v.id + !!v.watchedAt : '';
    if (mine.kind !== kind) {
      mine.kind = kind;
      mine.replaceChildren();
      mine.rate = null;
      if (!v.m) return;
      if (v.watchedAt) {
        mine.rate = rater(v.extra.rating || 0, n => guard(() => extra(v.id, { rating: n })));
        const date = el('input', { type: 'date', 'aria-label': 'Day you watched it', max: isoDay(Date.now()) });
        date.onchange = () => { if (!date.value) return; const [y, m, d] = date.value.split('-').map(Number), t = new Date(y, m - 1, d, 12).getTime(); if (t > 0) guard(() => patch(v.id, r => withViews(r, [...r.extra?.seen || [], Math.min(t, Date.now())]))); };
        mine.date = date; mine.when = el('span', { class: 'soft' });
        mine.append(el('div', { class: 'box mine' }, el('h3', { text: 'How was it?' }), mine.rate), el('div', { class: 'box', style: 'padding-block:2px' }, el('div', { class: 'line' }, el('span', { text: 'Watched' }), mine.when, date)));
      }
      const note = el('textarea', { class: 'note-in', rows: '1', maxlength: '2000', 'aria-label': 'Your note', placeholder: v.watchedAt ? 'What did you think?' : 'Who recommended it? Add a note' });
      note.value = v.extra.note || '';
      let t; const save = () => { clearTimeout(t); if (byId(v.id) && (byId(v.id).extra?.note || '') !== note.value.trim()) guard(() => extra(v.id, { note: note.value.trim() })); };
      note.oninput = () => { clearTimeout(t); t = setTimeout(save, 700); };
      note.onblur = save;
      mine.note = save;
      mine.append(el('label', { class: 'box', style: 'display:block' }, note));
    }
    if (v.m) {
      const before = v.watchedAt ? views(v.m).slice(0, -1).reverse() : views(v.m).reverse(), key = before.join();
      if (mine.past?.dataset.key !== key) {
        mine.past?.remove();
        mine.past = el('div', { class: 'box', 'data-key': key, style: 'padding-block:2px' }, ...before.map(t => el('div', { class: 'line' }, el('span', { text: v.watchedAt ? 'Also watched' : 'Watched before' }), el('span', { class: 'soft', text: dated(t) ? day(t) : 'No date' }),
          el('button', { class: 'round', 'aria-label': 'Remove this day', onclick: () => { const m = byId(v.id); guard(() => patch(v.id, x => { const seen = [...x.extra?.seen || []]; seen.splice(seen.indexOf(t), 1); return { ...x, extra: cleanExtra({ ...x.extra, seen }) }; })).then(ok => ok && toast('Day removed', () => patch(v.id, x => ({ ...x, extra: m.extra })))); } }, icon('close')))));
        if (before.length) mine.insertBefore(mine.past, mine.lastChild);
      }
    }
    if (mine.date && v.watchedAt) { const has = dated(v.watchedAt); mine.date.value = has ? isoDay(v.watchedAt) : ''; mine.when.textContent = has ? day(v.watchedAt) : 'Add the date'; }
  }
  function drawStory(list) {
    const name = setName(list), line = el('span', { class: 'sub' }), bars = el('span');
    story.draw = () => { const done = list.filter(haveSeen).length; line.textContent = done === list.length ? 'All ' + done + ' watched' : done + ' of ' + list.length + ' watched'; bars.replaceChildren(bar(done, list.length)); };
    story.replaceChildren(el('button', { class: 'box story', onclick: () => openSet(name, list) }, el('span', { class: 'trio' }, ...list.slice(0, 3).map(f => picture(f.poster, f.name))), el('span', { style: 'flex:1;min-width:0' }, el('b', { text: name + ' collection' }), line, bars), icon('next')));
    story.draw();
  }
  async function load() {
    const v = now();
    try {
      if (v.imdb && !(details?.about && details?.mins)) { details = { ...details, ...await lookup(v.imdb) }; if (!byFilm(v.imdb) || !view(x).m?.info) x.film ? x.film = details : null; draw(); }
      if (!details || shelfDone) return;
      shelfDone = true;
      await still;
      const g = details.genres, film = details;
      let parts = [], alike = [];
      // Drawn as soon as either answer is here, and once more with the other.
      const show = () => {
        const rest = alike.filter(p => !parts.some(f => f.id === p.id));
        if (gone || parts.length + rest.length < (parts.length ? 1 : 3)) return;
        const cards = [...parts.map(f => () => { const c = filmCard(f), after = planned(f) || (f.out || f.year) > (film.out || film.year); if (f === parts[0] && after) c.querySelector('.sub').textContent = ['Next part', planned(f) ? 'Not out yet' : f.year].filter(Boolean).join(' · '); else if (planned(f)) c.querySelector('.sub').textContent = 'Not out yet'; return c; }), ...rest.map(p => () => filmCard(p))], row = shelf('More like this', cards.splice(0, 4).map(f => f())), reel = row.querySelector('.reel');
        like.replaceChildren(row);
        drip(cards, some => reel.append(...some.map(f => f())), 3, () => like.contains(row));
      };
      const more = async () => {
        const pool = (await Promise.all(g.slice(0, 2).map(n => catalog('top', 'genre=' + n)))).flat(), seen = new Set([film.id]);
        alike = pool.filter(p => !seen.has(p.id) && seen.add(p.id)).map(p => [p.genres.filter(n => g.includes(n)).length + (p.director.some(n => film.director.includes(n)) ? 2 : 0) + p.rating / 20, p]).sort((a, b) => b[0] - a[0]).slice(0, 12).map(p => p[1]);
        show();
      };
      await Promise.all([more(), findParts(film).then(x => { parts = x; if (x.length) { show(); drawStory(byDay([film, ...x])); } })].map(p => p.catch(e => console.error(e))));
    } catch (e) { console.error(e); }
  }

  /* Opening and closing: the page is the poster, grown. */
  const start = () => {
    const r = source?.isConnected && source.getBoundingClientRect(), p = panel.getBoundingClientRect();
    if (!r || !r.width || r.bottom < 0 || r.top > innerHeight || calm.matches) return null;
    return { r, w: panel.offsetWidth, h: panel.offsetHeight, left: panel.offsetLeft, top: panel.offsetTop };
  };
  const small = ({ r, w, h, left, top }) => { const s = r.width / w, round = (parseFloat(getComputedStyle(source).borderRadius) || 0) / s; return { transform: `translate(${r.left - left}px,${r.top - top}px) scale(${s})`, clipPath: `inset(0 0 ${Math.max(0, h - r.height / s)}px 0 round ${round}px)` }; };
  const FULL = { transform: 'translate(0px,0px) scale(1)', clipPath: 'inset(0 0 0px 0 round 0px)' };
  let drag = null;
  function close() {
    if (gone) return;
    gone = true;
    mine.note?.();
    document.activeElement?.blur?.();
    dropLayer(l);
    const s = start(), here = drag || FULL;
    move(scrim, [{ opacity: scrim.style.opacity || 1 }, { opacity: 0 }], 320);
    if (s) {
      source.style.visibility = 'hidden';
      for (const n of [info, back, more]) move(n, [{ opacity: 0 }], 140, 'ease');
      move(panel, [here, small(s)], 400).onfinish = () => { source.style.visibility = ''; node.remove(); };
      scroll.scrollTo({ top: 0, behavior: 'instant' });
    } else move(panel, [{ ...here, opacity: 1 }, { transform: `translate(0px,${innerHeight}px) scale(.96)`, opacity: 1 }], 320).onfinish = () => node.remove();
  }
  back.onclick = close;
  scrim.onclick = close;
  more.onclick = () => {
    const v = now();
    openMenu(more, v.m ? [{ label: 'Edit title or photo', icon: 'edit', run: () => openEdit(v.id) }, { label: 'Wrong movie?', icon: 'swap', run: () => openSwap(v.id) }, ...(v.watchedAt || v.extra.seen ? [{ label: 'I haven’t watched it', icon: 'back', run: () => setWatched(v.id, null) }] : []), { label: 'Remove', icon: 'trash', danger: true, run: () => { close(); removeMovie(v.id); } }] : [{ label: 'Share', icon: 'share', run: () => share(v) }]);
  };
  pull(panel, {
    scroller: () => scroll, side: true,
    onMove: (d, dx, dy) => {
      if (!drag) cover(l, false);
      const k = Math.min(1, d / 420), s = 1 - k * .22, w = panel.offsetWidth, h = panel.offsetHeight;
      drag = { transform: `translate(${dx * .55 + w * (1 - s) / 2}px,${Math.max(0, dy) * .55 + h * (1 - s) / 3}px) scale(${s})`, clipPath: `inset(0 0 0px 0 round ${14 + k * 34}px)` };
      Object.assign(panel.style, drag);
      scrim.style.opacity = 1 - k * .7;
    },
    onEnd: go => {
      if (go) { tick(); return close(); }
      const from = drag;
      drag = null; scrim.style.opacity = ''; panel.style.transform = panel.style.clipPath = '';
      move(panel, [from, FULL], 360).onfinish = e => { e.target.cancel(); if (!drag) cover(l); };
    }
  });
  draw();
  const s = start();
  move(scrim, [{ opacity: 0 }, { opacity: 1 }], 300).onfinish = e => e.target.cancel();
  if (s) {
    source.style.visibility = 'hidden';
    for (const n of [info, back, more]) move(n, [{ opacity: 0 }, { opacity: 0, offset: .35 }, { opacity: 1 }], 480, 'ease').onfinish = e => e.target.cancel();
    move(panel, [small(s), FULL], 480).onfinish = e => { e.target.cancel(); source.style.visibility = ''; if (!drag) cover(l); };
  } else move(panel, [{ transform: `translateY(${innerHeight * .3}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 360).onfinish = e => { e.target.cancel(); if (!drag) cover(l); };
  panel.focus({ preventScroll: true });
  still = pause(500);
  load();
}
function openTrailer(title, yt) {
  openSheet(title, box => {
    box.append(el('iframe', { class: 'video', title: 'Trailer', src: 'https://www.youtube-nocookie.com/embed/' + yt + '?playsinline=1&autoplay=1&rel=0', allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }),
      el('a', { class: 'btn wide', href: 'https://www.youtube.com/watch?v=' + yt, target: '_blank', rel: 'noopener' }, 'Open in YouTube'));
  });
}

/* ---------- search and add ---------- */
function openSearch() {
  let kind = tab === 'series' ? 'series' : 'movies';
  const input = el('input', { type: 'search', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search', maxlength: '200' });
  const cancel = el('button', { class: 'text-btn', text: 'Done', style: 'color:var(--ink);font-size:17px' }), body = el('div', { class: 'scroll' }), kinds = el('div', { class: 'chips', role: 'group', 'aria-label': 'Search for' });
  const pickKind = k => { kind = k; input.placeholder = k === 'series' ? 'Any series' : 'Any movie'; input.setAttribute('aria-label', 'Search ' + k); for (const b of kinds.children) b.setAttribute('aria-pressed', b.dataset.kind === k); };
  kinds.append(...[['movies', 'Movies'], ['series', 'Series']].map(([k, text]) => el('button', { class: 'chip', text, 'data-kind': k, onclick: () => { tick(); pickKind(k); clearTimeout(timer); run(); } })));
  pickKind(kind);
  const node = el('div', { class: 'layer find', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search' }, el('div', { class: 'find-top' }, el('div', { class: 'find-box' }, icon('search'), input), cancel), kinds, body);
  const close = () => { if (!layers.includes(l)) return; input.blur(); dropLayer(l); move(node, [{ opacity: 1 }, { opacity: 0 }], 200, 'ease').onfinish = () => node.remove(); };
  const l = pushLayer(node, { close });
  let turn = 0, timer;
  const hit = f => {
    const pic = picture(f.poster, f.name), plus = el('button', { class: 'quick' }, el('span', {}, icon('plus')));
    const row = el('div', { class: 'hit', 'data-film': f.id }, el('button', { class: 'tile', onclick: () => { input.blur(); remember(f); openMovie({ film: f }, pic); } }, pic, el('span', {}, el('b', { text: f.name }), el('span', { class: 'sub', text: [f.year, f.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ') }))), plus);
    plus.onclick = () => { if (byFilm(f.id)) return openMovie({ film: f }, pic); remember(f); addFilm(f); };
    markQuick(row);
    return row;
  };
  const remember = f => { prefs.recent = [f, ...(prefs.recent || []).filter(r => r.id !== f.id)].slice(0, 6); keep(); };
  const byHand = q => el('div', { class: 'hit' }, el('button', { class: 'tile', onclick: () => { input.blur(); close(); openEdit(null, q); } }, el('span', { class: 'pic', style: 'place-content:center;align-items:center' }, icon('plus')), el('span', {}, el('b', { text: 'Add “' + q + '” myself' }), el('span', { class: 'sub', text: 'With your own photo, for movies that aren’t found' }))));
  const showHit = f => {
    const row = el('div', { class: 'hit', 'data-show': f.id }, el('button', { class: 'tile', onclick: () => { input.blur(); openShow(f); } }, picture(f.poster, f.name), el('span', {}, el('b', { text: f.name }), el('span', { class: 'sub', text: f.year }))), el('button', { class: 'quick', onclick: () => byShow(f.id) ? openShow(f) : addShow(f) }, el('span')));
    markShow(row);
    return row;
  };
  async function runShows(q) {
    const mine = ++turn;
    try {
      const found = arabic(q) ? findArabic(q, await listed('shows')) : await showList(q ? 'search=' + encodeURIComponent(q) : '');
      if (mine === turn) body.replaceChildren(...(q ? [] : [el('h3', { text: 'Popular now' })]), ...found.slice(0, 25).map(showHit), ...(found.length ? [] : [el('p', { class: 'soft pad', text: 'No series found with that name.' })]));
    } catch { if (mine === turn) body.replaceChildren(offline(run)); }
    body.scrollTop = 0;
  }
  async function idle() {
    const mine = ++turn, recent = (prefs.recent || []).filter(f => f && f.id && f.name && Array.isArray(f.genres));
    body.replaceChildren(...(recent.length ? [el('h3', { text: 'Recent' }), ...recent.map(hit)] : []));
    const top = await catalog('top').catch(() => []);
    if (mine === turn && top.length) body.append(el('h3', { text: 'Popular now' }), ...top.filter(f => !byFilm(f.id)).slice(0, 10).map(hit));
  }
  async function run() {
    const q = input.value.trim();
    if (kind === 'series') return runShows(q);
    const mine = ++turn;
    if (!q) return idle();
    const own = movies.filter(m => norm(m.title).includes(norm(q)) && norm(q) && !m.extra?.imdb).slice(0, 3);
    const ownRow = m => { const pic = picture(m.photo, m.title); return el('div', { class: 'hit' }, el('button', { class: 'tile', onclick: () => { input.blur(); openMovie({ id: m.id }, pic); } }, pic, el('span', {}, el('b', { text: m.title }), el('span', { class: 'sub', text: m.watchedAt ? 'Watched' : 'On My List' })))); };
    try {
      const found = await searchFilms(q);
      if (mine !== turn) return;
      const rest = found.slice(7, 25), last = byHand(q);
      body.replaceChildren(...own.map(ownRow), ...found.slice(0, 7).map(hit), last);
      drip(rest, some => last.before(...some.map(hit)), 4, () => mine === turn && body.contains(last));
    } catch {
      if (mine === turn) body.replaceChildren(...own.map(ownRow), byHand(q), offline(run));
    }
    body.scrollTop = 0;
  }
  input.oninput = () => { clearTimeout(timer); turn++; timer = setTimeout(run, input.value.trim() ? 260 : 0); };
  input.onkeydown = e => { if (e.key === 'Enter') { clearTimeout(timer); run(); input.blur(); } };
  body.addEventListener('touchmove', () => { if (document.activeElement === input) input.blur(); }, { passive: true });
  cancel.onclick = close;
  // Only fades, never slides: a box focused while it moves can leave the iPhone's bottom bar stuck.
  move(node, [{ opacity: 0 }, { opacity: 1 }], 200, 'ease').onfinish = e => { e.target.cancel(); cover(l); };
  input.focus({ preventScroll: true });
  run();
}

/* ---------- add by hand, edit, fix a wrong match ---------- */
function openEdit(id, typed = '') {
  const m = id ? byId(id) : null;
  let photo = m?.photo || null, open = true, busy = false;
  openSheet(m ? 'Edit movie' : 'Add movie', (box, close) => {
    const title = el('input', { maxlength: '200', autocomplete: 'off', enterkeyhint: 'done' }), err = el('p', { class: 'err', role: 'alert' }), choices = el('div', { class: 'choices' }), file = el('input', { type: 'file', accept: 'image/*', hidden: true });
    title.value = m?.title || typed;
    const pic = el('span', { class: 'pic' }), find = el('button', { type: 'button', class: 'btn', text: 'Find photos' }), own = el('button', { type: 'button', class: 'btn', text: 'Choose my own' }), save = el('button', { class: 'btn white wide', text: 'Save' });
    const pick = p => { photo = p; setPic(pic, photo || m?.info?.poster, title.value || 'Movie'); for (const b of choices.children) b.setAttribute('aria-pressed', b.firstChild.src === p); };
    pick(photo);
    find.onclick = async () => {
      err.textContent = '';
      if (!title.value.trim()) return err.textContent = 'Enter a movie title first.';
      find.disabled = true; find.textContent = 'Searching…';
      try {
        const found = await findPhotos(title.value.trim());
        if (!open) return;
        choices.replaceChildren(...found.map((src, i) => el('button', { type: 'button', 'aria-label': 'Photo ' + (i + 1), onclick: () => pick(src) }, el('img', { alt: '', src }))));
        if (found.length) pick(found[0]); else err.textContent = 'No photos found. Check the title or choose your own.';
      } catch (e) { console.error(e); err.textContent = e.name === 'Error' ? e.message : 'Can’t reach the photo search. Check your connection.'; }
      finally { find.disabled = false; find.textContent = 'Find photos'; }
    };
    own.onclick = () => file.click();
    file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f) return; try { const p = await toJpeg(f); if (open) pick(p); } catch { err.textContent = 'That photo can’t be opened. Try a JPG or PNG.'; } };
    const form = el('form', {}, el('label', { class: 'field' }, 'Movie title', title), el('div', { class: 'photo-row' }, pic, el('div', {}, find, ' ', own, file)), choices, err, save);
    form.onsubmit = async e => {
      e.preventDefault();
      const name = title.value.trim();
      if (!name) return err.textContent = 'Enter a movie title.';
      if (busy) return;
      busy = true;
      const key = m?.id || crypto.randomUUID();
      const ok = await guard(() => m ? patch(key, x => ({ ...x, title: name, photo })) : put({ id: key, title: name, watchedAt: null, photo, added: Date.now(), extra: {} }));
      busy = false;
      if (!ok) return;
      close();
      if (!m) { toast('Added to My List'); fill(); }
    };
    box.append(form);
  }, { onclose: () => { open = false; } });
}
function openSwap(id) {
  openSheet('Which movie is it?', (box, close) => {
    box.append(el('p', { class: 'soft', text: 'Looking…' }));
    const m = byId(id);
    searchFilms(m.title).then(found => box.replaceChildren(...(found.length ? found.slice(0, 15).map(f => el('div', { class: 'hit', style: 'padding-inline:0' }, el('button', { class: 'tile', onclick: async () => {
      const ok = await guard(() => patch(id, x => ({ ...x, title: f.name, photo: null, poster: f.poster, info: null, extra: { ...x.extra, imdb: f.id } })));
      if (ok) { close(); fill(); toast('Changed to ' + f.name, () => patch(id, x => ({ ...x, title: m.title, photo: m.photo, poster: m.poster, info: m.info, extra: m.extra }))); }
    } }, picture(f.poster, f.name), el('span', {}, el('b', { text: f.name }), el('span', { class: 'sub', text: f.year })))))
      : [el('p', { class: 'soft', text: 'Nothing found with that title. Edit the title and try again.' })])), () => box.replaceChildren(el('p', { class: 'soft', text: 'Can’t reach the movie library. Check your internet.' })));
  }, { full: true });
}

/* ---------- pick one for tonight ---------- */
function openPick() {
  let mood = 'any', mins = 0, run = 0;
  openSheet('Movie night', (box, close) => {
    const side = 'margin:0 -20px;padding-inline:20px', times = el('div', { class: 'chips', style: side, role: 'group', 'aria-label': 'How much time do you have?' }), moods = el('div', { class: 'chips', style: side, role: 'group', 'aria-label': 'What are you in the mood for?' }), stage = el('div', { class: 'spin' }), won = el('div', { class: 'won', role: 'status' }), go = el('button', { class: 'btn white' }, 'See it'), spinAgain = el('button', { class: 'btn' }, icon('dice'), 'Spin again');
    let winner = null, winPic = null, last = null;
    const chip = (text, on, pick) => el('button', { class: 'chip', text, 'aria-pressed': on, onclick: () => { const at = [times.scrollLeft, moods.scrollLeft]; tick(); pick(); chips(); [times.scrollLeft, moods.scrollLeft] = at; spin(); } });
    const chips = () => {
      times.replaceChildren(...[[0, 'Any length'], [90, '1½ h'], [120, '2 h'], [150, '2½ h']].map(([n, text]) => chip(text, mins === n, () => { mins = n; })));
      moods.replaceChildren(...Object.entries(MOODS).map(([k, v]) => chip(v.label, mood === k, () => { mood = k; })));
    };
    async function spin() {
      const mine = ++run, pool = fits(movies.filter(m => !m.watchedAt && !wait(m.info)), mood, mins);
      winner = null; winPic = null;
      go.disabled = true; spinAgain.disabled = pool.length < 2;
      if (!pool.length) { stage.replaceChildren(el('p', { class: 'soft', text: 'Nothing on your list fits that. Try more time or another mood.' })); won.replaceChildren(); return; }
      const others = pool.filter(m => m.id !== last), pick = (others.length ? others : pool)[Math.floor(Math.random() * (others.length || pool.length))];
      const order = Array.from({ length: 16 }, () => pool[Math.floor(Math.random() * pool.length)]);
      order[13] = pick;
      if (pool.length > 1) for (const i of [12, 14]) if (order[i] === pick) order[i] = pool.find(m => m !== pick);
      const pics = order.map(m => picture(m.photo || m.info?.poster || m.poster, m.title)), row = el('div', { class: 'spin-row' }, ...pics.slice(0, 5));
      stage.replaceChildren(row);
      won.replaceChildren();
      await drip(pics.slice(5), some => row.append(...some), 4, () => mine === run && row.isConnected);
      if (mine !== run || !row.isConnected) return;
      // The posters are loaded before they roll by, but a slow connection doesn't hold the spin for long.
      const imgs = pics.flatMap(p => [...p.querySelectorAll('img')]);
      for (const i of imgs) i.loading = 'eager';
      await Promise.race([Promise.all(imgs.map(i => i.decode().catch(() => {}))), new Promise(ok => setTimeout(ok, calm.matches ? 0 : 900))]);
      if (mine !== run || !row.isConnected) return;
      // Measured where they really are, as browsers lay out a row wider than the screen in their own ways.
      const mid = n => { const r = n.getBoundingClientRect(); return r.left + r.width / 2; }, at = i => `translateX(${mid(stage) - mid(pics[i])}px)`;
      const a = move(row, [{ transform: at(1) }, { transform: at(13) }], 2100, 'cubic-bezier(.12,.75,.16,1)');
      a.onfinish = () => {
        if (mine !== run) return;
        tick();
        winner = pick; winPic = pics[13]; last = pick.id;
        move(winPic, [{ transform: 'scale(1)' }, { transform: 'scale(1.1)' }, { transform: 'scale(1.05)' }], 420);
        won.replaceChildren(el('b', { text: pick.title }), el('span', { class: 'soft', text: [pick.info?.year, length(pick.info?.mins), pick.info?.genres[0]].filter(Boolean).join(' · ') }), pick.info?.mins ? el('span', { class: 'ends', text: 'Start now and it ends at ' + format(new Date(Date.now() + pick.info.mins * 6e4), { hour: 'numeric', minute: '2-digit' }) }) : '');
        go.disabled = false;
      };
    }
    go.disabled = spinAgain.disabled = true;   // until the first spin has landed
    go.onclick = () => { if (!winner) return; const id = winner.id; if (upNext?.id !== id) extra(id, { pin: Date.now() }).catch(console.error); close(); openMovie({ id }, winPic); };
    spinAgain.onclick = spin;
    chips();
    box.append(el('p', { class: 'ask', text: 'How much time do you have?' }), times, el('p', { class: 'ask', text: 'What are you in the mood for?' }), moods, stage, won, el('div', { class: 'acts', style: 'margin-top:12px' }, go, spinAgain));
    pause(430).then(() => box.isConnected && spin());
  });
}

/* ---------- the year in numbers: every number opens the movies behind it ---------- */
const statsYears = () => [...new Set(movies.flatMap(views).filter(dated).map(t => new Date(t).getFullYear()))].sort((a, b) => b - a);
const statsYear = () => statsYears().includes(prefs.year) ? prefs.year : 0;   // the year chosen in the stats; 0 is all time
function openStats() {
  openSheet('Your movies', box => {
    const draw = () => {
      const years = statsYears(), y = statsYear(), s = stats(movies, y), most = Math.max(...s.months), title = t => y ? t + ', ' + y : t;
      const behind = (t, fits, sort, side, top) => () => { tick(); openBehind(t, () => watched(movies, y).filter(fits).sort(sort), side, top); };
      const num = (v, t, run) => el('button', { disabled: run ? null : '', onclick: run }, el('b', { text: v }), t);
      const list = (head, rows) => rows.length ? [el('h3', { class: 'soft', style: 'font-size:15px;margin-bottom:6px', text: head }), el('div', { class: 'group' }, ...rows.map(([n, c, run]) => el('button', { class: 'line', onclick: run }, el('span', { text: n }), el('span', { class: 'soft', text: c }), icon('next'))))] : [];
      box.replaceChildren(...(years.length ? [el('div', { class: 'chips', style: 'margin:0 -20px;padding-inline:20px' }, ...[0, ...years].map(v => el('button', { class: 'chip', text: v || 'All time', 'aria-pressed': v === y, onclick: () => { tick(); prefs.year = v; keep(); render(); } })))] : []),
        el('div', { class: 'nums' },
          num(s.total, s.total === 1 ? 'movie' : 'movies', s.total ? behind(title('Watched'), () => true, newest, watchDay) : null),
          num(s.hours, s.hours === 1 ? 'hour' : 'hours', s.hours ? behind(title('Longest first'), m => m.info?.mins, (a, b) => b.info.mins - a.info.mins, m => length(m.info.mins)) : null),
          num(s.average ? s.average.toFixed(1) : '–', 'average stars', s.average ? behind(title('Your stars'), m => m.extra?.rating, (a, b) => b.extra.rating - a.extra.rating, stars) : null)),
        s.total ? el('button', { class: 'btn white wide', style: 'margin-bottom:16px', onclick: () => openStory(y) }, icon('play'), 'Your ' + (y || 'life') + ' in movies') : '',
        ...(y ? [el('h3', { class: 'soft', style: 'font-size:15px', text: 'Movies each month' }),
        el('div', { class: 'bars' }, ...s.months.map((n, i) => {
          const d = new Date(y, i, 1), name = format(d, { month: 'long' });
          return el('button', { disabled: n ? null : '', 'aria-label': name + ': ' + plural(n, 'movie'), onclick: behind(name + ' ' + y, m => views(m).some(t => dated(t) && new Date(t).getFullYear() === y && new Date(t).getMonth() === i), newest, watchDay) }, n || '', el('i', { style: 'height:' + (n ? Math.max(6, n / most * 80) : 0) + 'px' }), el('u', { text: format(d, { month: 'narrow' }) }));
        }))] : []),
        ...(s.best ? list('Your favourite', [[s.best.title, stars(s.best), () => openMovie({ id: s.best.id })]]) : []),
        ...list('Most watched genres', s.genres.map(([n, c]) => [n, c, behind(title(n), m => m.info?.genres?.includes(n), newest, watchDay)])),
        ...list('Directors', s.directors.map(([n, c]) => [n, c, behind(title(n), m => m.info?.director?.includes(n), newest, watchDay, () => el('button', { class: 'btn wide', style: 'margin-bottom:12px', text: 'All movies by ' + n, onclick: () => openPerson(n, movies.find(m => m.info?.director?.includes(n)).extra.imdb) }))])));
    };
    draw();
    return draw;
  });
}
const lastSeen = m => views(m).at(-1), newest = (a, b) => lastSeen(b) - lastSeen(a), stars = m => m.extra.rating + ' ★';
const watchDay = m => (dated(lastSeen(m)) ? day(lastSeen(m)) : 'No date') + (views(m).length > 1 ? ' · watched ' + times(views(m).length) : '');
function openBehind(title, films, side, top, none = 'No movies here any more.') {
  openSheet(title, (box, close) => {
    const draw = () => {
      const all = films();
      box.replaceChildren(...(top ? [top(close)] : []), ...(all.length ? all.map(m => {
        const pic = picture(m.photo || m.info?.poster || m.poster, m.title);
        return el('div', { class: 'hit', style: 'padding-inline:0' }, el('button', { class: 'tile', onclick: () => openMovie({ id: m.id }, pic) }, pic, el('span', {}, el('b', { text: m.title }), el('span', { class: 'sub', text: [m.info?.year, side(m)].filter(Boolean).join(' · ') }))));
      }) : [el('p', { class: 'soft', text: none })]));
    };
    draw();
    return draw;
  });
}

/* ---------- the yearly goal: a bucket that fills up ---------- */
// Plain glass in the theme's own colours; the level is how far the year's goal has come.
const BUCKET = (full, id) => {
  const top = 100 - full * 80, body = 'M17 18h66l-8.600 76a7 7 0 0 1-7 6.200H32.600a7 7 0 0 1-7-6.200z';
  return `<svg viewBox="0 0 100 108" aria-hidden="true"><defs><clipPath id="${id}"><path d="${body}"/></clipPath><linearGradient id="${id}f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--hi)"/><stop offset="1" stop-color="var(--accent)" stop-opacity=".55"/></linearGradient></defs>
  <g clip-path="url(#${id})" stroke="none"><rect width="100" height="108" fill="rgb(var(--i)/.08)"/>${full ? `<rect y="${top}" width="100" height="${108 - top}" fill="url(#${id}f)"/><rect y="${top}" width="100" height="1.500" fill="rgb(var(--i)/.55)"/>` : ''}<path d="M26 18h7l5 84h-7z" fill="rgb(var(--i)/.14)"/></g>
  <path d="${body}" fill="none" stroke="rgb(var(--i)/.4)" stroke-width="2"/><path d="M12 18h76" stroke="rgb(var(--i)/.85)" stroke-width="4"/></svg>`;
};
function drawGoal() {
  const card = $('goalCard'), y = new Date().getFullYear(), goal = prefs.goal || 0, done = stats(movies, y).total, key = [y, goal, done, movies.length > 0].join();
  card.hidden = !movies.length;
  if (card.dataset.key === key) return;
  const grew = card.dataset.key && goal;
  card.dataset.key = key;
  const { full, ahead } = pace(done, goal), left = goal - done;
  const pic = el('i', { class: 'bucket' });
  pic.innerHTML = BUCKET(full, 'bucketA');
  card.replaceChildren(pic, el('span', {}, el('b', { text: goal ? done + ' of ' + plural(goal, 'movie') : 'Set a goal for ' + y }),
    !goal ? 'Fill the bucket, one movie at a time' : left <= 0 ? 'You did it! The bucket is full' : ahead > 0 ? ahead + ' ahead of plan, ' + left + ' to go' : ahead < 0 ? -ahead + ' behind plan, ' + left + ' to go' : 'Right on plan, ' + left + ' to go'), icon('next'));
  card.onclick = goal ? openGoalMovies : openGoal;
  if (grew && done) move(pic, [{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'none' }], 500).onfinish = e => e.target.cancel();
}
// The movies that count for this year's goal, the latest first.
function openGoalMovies() {
  tick();
  const y = new Date().getFullYear();
  openBehind('Your ' + y + ' goal', () => watched(movies, y).sort((a, b) => b.watchedAt - a.watchedAt), m => 'Watched ' + day(m.watchedAt), close => {
    const done = stats(movies, y).total, goal = prefs.goal, pic = el('i', { class: 'bucket' });
    pic.innerHTML = BUCKET(pace(done, goal).full, 'bucketC');
    return el('div', { class: 'goal-top' }, pic, el('span', {}, el('b', { text: done + ' of ' + goal }), done < goal ? goal - done + ' to go' : 'You did it!'), el('button', { class: 'chip', text: 'Change goal', onclick: () => { close(); openGoal(); } }));
  }, 'Movies you watch in ' + y + ' show up here.');
}
function openGoal() {
  const y = new Date().getFullYear();
  openSheet('Your ' + y + ' goal', (box, close) => {
    let n = prefs.goal || 50;
    const pic = el('div', { class: 'bucket large' }), num = el('b', { role: 'status' }), text = el('p', { class: 'soft' });
    const draw = () => { const per = n / 12; pic.innerHTML = BUCKET(pace(stats(movies, y).total, n).full, 'bucketB'); num.textContent = plural(n, 'movie'); text.textContent = per >= 1.5 ? 'About ' + Math.round(per) + ' a month' : per >= .75 ? 'About one a month' : 'One every ' + plural(Math.round(12 / n), 'month'); };
    const step = (label, by) => el('button', { class: 'btn', text: label, 'aria-label': (by > 0 ? 'Add ' : 'Take away ') + Math.abs(by), onclick: () => { tick(); n = Math.min(999, Math.max(1, n + by)); draw(); } });
    const set = v => { prefs.goal = v; keep(); close(); render(); };
    draw();
    box.append(el('div', { class: 'goal' }, pic, num, text), el('div', { class: 'acts', style: 'margin-bottom:12px' }, step('−10', -10), step('−1', -1), step('+1', 1), step('+10', 10)), el('button', { class: 'btn white wide', text: 'Save goal', onclick: () => set(n) }),
      prefs.goal ? el('button', { class: 'text-btn', style: 'width:100%;justify-content:center;margin-top:6px', text: 'Remove the goal', onclick: () => set(0) }) : '');
  });
}

/* ---------- the diary: a calendar with the posters of what was watched ---------- */
const WEEK = (() => { try { const l = new Intl.Locale(navigator.language); return (l.getWeekInfo?.() || l.weekInfo).firstDay % 7; } catch { return 0; } })();   // 0 is Sunday; the phone's region decides
function openDiary() {
  tick();
  openSheet('Movie diary', box => {
    let shape = '';
    const draw = () => {
      const months = diary(movies), now = JSON.stringify(months.map(x => [x.year, x.month, x.days.map(d => d.map(m => [m.id, m.title, (m.photo || m.info?.poster || m.poster || '').slice(-60)]))]));
      if (now === shape) return;
      shape = now;
      const names = Array.from({ length: 7 }, (_, i) => format(new Date(2023, 0, 1 + (WEEK + i) % 7), { weekday: 'narrow' })), loose = movies.filter(m => m.watchedAt && !views(m).some(dated)).length;
      const weeks = all => Array.from({ length: Math.ceil(all.length / 7) }, (_, i) => () => el('div', { class: 'dy-days' }, ...all.slice(i * 7, i * 7 + 7).map(f => f())));
      const waiting = [];
      const month = (x, now) => {
        const at = d => new Date(x.year, x.month, d, 12), skip = (new Date(x.year, x.month, 1).getDay() - WEEK + 7) % 7;
        const head = el('section', { class: 'dy' }, el('div', { class: 'dy-head' }, el('h3', { text: format(at(1), { month: 'long', year: 'numeric' }) }), el('span', { class: 'soft', text: plural(x.total, 'movie') + (x.mins ? ', ' + length(x.mins) : '') })),
          el('div', { class: 'dy-week', 'aria-hidden': 'true' }, ...names.map(n => el('span', { text: n }))));
        const rows = weeks([...Array.from({ length: skip }, () => () => el('i')), ...x.days.map((list, i) => () => {
            const t = at(i + 1).getTime(), title = day(t);
            if (!list.length) return el('span', { class: 'dy-day', text: i + 1 });
            const pic = picture(list[0].photo || list[0].info?.poster || list[0].poster, list[0].title);
            return el('button', { class: 'dy-day on', 'aria-label': title + ': ' + list.map(m => m.title).join(', '), onclick: () => list.length === 1 ? openMovie({ id: list[0].id }, pic) : openBehind(title, () => movies.filter(m => views(m).some(v => dated(v) && isoDay(v) === isoDay(t))), m => m.extra?.rating ? stars(m) : '') }, pic, el('b', { text: i + 1 }), list.length > 1 ? el('em', { text: '+' + (list.length - 1) }) : '');
          })]);
        for (const row of rows) if (now) head.append(row()); else waiting.push([head, row]);
        return head;
      };
      // The latest month comes in with the window; the others once it has stopped moving, a week at a time.
      const mine = now, first = !calm.matches && !box.firstChild, end = el('div'), older = first ? months.slice(2) : [];
      box.replaceChildren(...(first ? months.slice(0, 2) : months).map(x => month(x, !first)), end, ...(months.length ? [] : [el('p', { class: 'soft', text: 'Movies show up here on the day you watched them. Open a watched movie to add its date.' })]), ...(loose && months.length ? [el('p', { class: 'soft', style: 'font-size:14px', text: plural(loose, 'movie') + ' without a date ' + (loose === 1 ? 'isn’t' : 'aren’t') + ' here. Open one to add its day.' })] : []));
      if (first) drip(waiting, some => some.forEach(([head, row]) => head.append(row())), 2, () => shape === mine && box.isConnected)
        .then(() => pause(200)).then(() => drip(older, ([x]) => { const m = month(x, true); end.before(m); m.lastChild.getBoundingClientRect(); }, 1, () => shape === mine && box.isConnected));
    };
    draw();
    return draw;
  }, { full: true });
}

/* ---------- the battle: two movies, one tap, until there is a top 10 ---------- */
const ROUNDS = 10;
function openBattle() {
  tick();
  openSheet('Movie battle', box => {
    const all = () => movies.filter(m => m.watchedAt), face = m => picture(m.photo || bigger(m.info?.poster || m.poster), m.title);
    let round = 0, before = [], busy = false;
    const save = b => { prefs.battle = b; keep(); drawFun(); };
    function top() {
      const list = ranking(all(), prefs.battle || {}).slice(0, 10), [first, ...rest] = list, open = (m, pic) => () => openMovie({ id: m.id }, pic);
      if (!first) return start();
      const big = face(first);
      box.replaceChildren(el('div', { class: 'bt-first' }, el('button', { class: 'tile', 'aria-label': 'Number 1, ' + first.title, onclick: open(first, big) }, big), el('b', {}, icon('crown'), first.title), el('span', { class: 'soft', text: 'Your number 1' })),
        el('button', { class: 'btn white wide', style: 'margin:0 0 14px', onclick: () => { tick(); start(); } }, icon('swap'), plural(ROUNDS, 'more battle')),
        ...rest.map((m, i) => { const pic = picture(m.photo || m.info?.poster || m.poster, m.title); return el('div', { class: 'hit', style: 'padding-inline:0' }, el('b', { class: 'bt-n', text: i + 2 }), el('button', { class: 'tile', onclick: open(m, pic) }, pic, el('span', {}, el('b', { text: m.title }), el('span', { class: 'sub', text: m.info?.year || '' })))); }),
        el('button', { class: 'text-btn', style: 'width:100%;justify-content:center;margin-top:8px', text: 'Start over', onclick: () => { const old = prefs.battle; save(undefined); start(); toast('Your top 10 was cleared', () => { save(old); top(); }); } }));
      box.scrollTop = 0;
    }
    function start() { round = 0; before = []; turn(); }
    function turn(pair) {
      const list = all(), two = pair || nextPair(list, prefs.battle || {});
      if (!two) return box.replaceChildren(el('p', { class: 'soft', text: 'Mark at least two movies as watched to let them battle.' }));
      busy = false;
      const choose = won => {
        if (busy) return;
        busy = true; tick();
        before.push({ battle: prefs.battle, two });
        save(fight(prefs.battle || {}, two[0], two[1], won));
        round++;
        cards.forEach((c, i) => { const w = won === .5 ? null : won === 1 ? i === 0 : i === 1; c.classList.toggle('won', w === true); c.classList.toggle('lost', w === false); });
        setTimeout(() => { if (box.isConnected) round >= ROUNDS ? top() : turn(); }, calm.matches ? 0 : 480);
      };
      const cards = two.map((m, i) => el('button', { class: 'bt-card', onclick: () => choose(i ? 0 : 1) }, face(m), el('b', { text: m.title }), el('span', { class: 'soft', text: m.info?.year || '' })));
      box.replaceChildren(el('div', { class: 'bt-top' }, el('h3', { text: 'Which one is better?' }), bar(round, ROUNDS)), el('div', { class: 'bt-two' }, cards[0], el('i', { 'aria-hidden': 'true', text: 'VS' }), cards[1]),
        el('button', { class: 'btn wide', text: 'Too close to call', onclick: () => choose(.5) }),
        el('button', { class: 'text-btn', style: 'width:100%;justify-content:center;margin-top:6px', text: 'Undo the last one', disabled: before.length ? null : '', onclick: () => { const last = before.pop(); if (!last || busy) return; tick(); save(last.battle); round--; turn(last.two); } }));
      if (!calm.matches) cards.forEach((c, i) => c.animate([{ opacity: 0, transform: `translateX(${i ? 40 : -40}px) rotate(${i ? 5 : -5}deg)` }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.9,.3,1.1)' }));
    }
    top();
  }, { full: true });
}
function drawFun() {
  const seen = movies.filter(m => m.watchedAt), best = ranking(seen, prefs.battle || {})[0];
  $('seenFun').hidden = !seen.length;
  $('battleBtn').hidden = seen.length < 3;
  $('battleBtn').lastElementChild.textContent = best ? 'Number 1: ' + best.title : 'Find your top 10';
}
$('diaryBtn').onclick = openDiary;
$('battleBtn').onclick = openBattle;

/* ---------- your year in movies: a picture to share ---------- */
function drawCard(y, s) {
  const c = el('canvas', { width: '1080', height: '1920' }), x = c.getContext('2d'), sans = '-apple-system, system-ui, "Segoe UI", sans-serif';
  // The card wears the theme chosen in Settings.
  const css = getComputedStyle(document.documentElement), v = n => css.getPropertyValue('--' + n).trim(), rgb = (n, o = 1) => `rgba(${v(n).split(' ').join(',')},${o})`;
  const ink = rgb('i'), faint = rgb('i', .62), hi = v('hi');
  x.fillStyle = rgb('g'); x.fillRect(0, 0, 1080, 1920);
  for (const [gx, gy, size, color] of [[940, 120, 900, hi], [60, 1750, 800, v('accent')]]) { const g = x.createRadialGradient(gx, gy, 0, gx, gy, size); g.addColorStop(0, color); g.addColorStop(1, rgb('g', 0)); x.globalAlpha = .34; x.fillStyle = g; x.fillRect(0, 0, 1080, 1920); }
  x.globalAlpha = 1; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
  const write = (t, at, size, weight = 700, color = ink, wide = 920, px = 540) => { do { x.font = `${weight} ${size}px ${sans}`; size -= 2; } while (x.measureText(t).width > wide && size > 26); let cut = t; while (x.measureText(cut).width > wide && cut.length > 2) cut = cut.slice(0, -2).trimEnd() + '…'; x.fillStyle = color; x.fillText(cut, px, at); };
  const panel = (px, py, w, h) => { x.fillStyle = rgb('i', .08); x.beginPath(); x.roundRect(px, py, w, h, 48); x.fill(); };
  write(y ? 'My ' + y : 'My life', 250, 110, 800); write('in movies', 360, 84, 700, hi);
  const hero = s.hours || s.total;
  write(String(hero), 720, 330, 800); write(s.hours ? (s.hours === 1 ? 'hour' : 'hours') + ' of movies' : s.total === 1 ? 'movie' : 'movies', 810, 58, 600, faint);
  panel(80, 890, 445, 250); panel(555, 890, 445, 250);
  write(String(s.total), 1030, 120, 800, ink, 400, 302); write(s.total === 1 ? 'movie' : 'movies', 1095, 42, 600, faint, 400, 302);
  write(s.average ? s.average.toFixed(1) + ' ★' : '–', 1030, 120, 800, v('star'), 400, 777); write('average stars', 1095, 42, 600, faint, 400, 777);
  let at = 1170;
  const most = Math.max(...s.months), rows = [['Favourite movie', s.best?.title], ['Top genre', s.genres[0]?.[0]], y ? ['Busiest month', most ? format(new Date(y, s.months.indexOf(most), 1), { month: 'long' }) : ''] : ['Top director', s.directors[0]?.[0]]].filter(r => r[1]);
  for (const [a, b] of rows) { panel(80, at, 920, 170); write(a, at + 62, 38, 600, faint); write(b, at + 132, 62, 800); at += 200; }
  write('Popcorn', 1850, 46, 700, faint);
  return c;
}
// The picture with the numbers, and the button that shares it.
function shareCard(y, s) {
    const name = y ? 'My ' + y + ' in movies' : 'My life in movies', c = drawCard(y, s), pic = el('img', { class: 'year-card', alt: name + ', a picture with your numbers' }), go = el('button', { class: 'btn white wide', disabled: true }, icon('share'), 'Share');
    // The picture is made before the tap: the iPhone only opens its share window straight from one.
    c.toBlob(blob => {
      if (!blob) return toast('The picture didn’t work. Please try again.');
      const file = new File([blob], 'popcorn-' + (y || 'all') + '.png', { type: 'image/png' });
      pic.src = c.toDataURL('image/png');
      go.disabled = false;
      go.onclick = async () => {
        try {
          if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
          const u = URL.createObjectURL(file); el('a', { href: u, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
        } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('Sharing isn’t working right now.'); } }
      };
    }, 'image/png');
    return [pic, go];
}

/* ---------- the year as a story: full pages that turn by themselves, or with a tap ---------- */
const PAGE_TIME = 6500;
function openStory(y) {
  // All pages tell the same numbers, also when a movie's details arrive meanwhile.
  const pages = storyPages(movies, y), sums = stats(movies, y);
  if (!pages.length) return;
  tick();
  const poster = m => picture(m.photo || bigger(m.info?.poster || m.poster), m.title), name = y ? 'Your ' + y : 'Your life', when = y ? 'in ' + y : 'so far';
  const line = (cls, text) => el('p', { class: cls, text });
  const draw = {
    start: p => { const posters = p.all.filter(m => m.photo || m.info?.poster || m.poster), wall = (posters.length ? posters : p.all).slice(0, 16), tiles = Array.from({ length: 16 }, (_, i) => poster(wall[i % wall.length])); return [el('div', { class: 'rw-wall', 'aria-hidden': 'true' }, ...tiles), el('div', { class: 'rw-low' }, line('rw-huge', name), line('rw-big hi', 'in movies'))]; },
    time: p => { const n = p.hours || p.total, num = el('p', { class: 'rw-num', text: n }); if (!calm.matches && n > 1) { const t0 = performance.now(), up = t => { const k = Math.min(1, Math.max(0, (t - t0) / 1400)); num.textContent = Math.round(n * (1 - (1 - k) ** 3)); if (k < 1 && num.isConnected) requestAnimationFrame(up); }; num.textContent = 0; requestAnimationFrame(up); } return [line('rw-small', p.hours ? 'You watched' : 'You saw'), num, line('rw-big hi', p.hours ? (p.hours === 1 ? 'hour' : 'hours') + ' of movies' : p.total === 1 ? 'movie' : 'movies'), p.hours ? line('rw-small', plural(p.total, 'movie') + (p.hours >= 36 ? '. That’s ' + (p.hours / 24).toFixed(1).replace('.0', '') + ' full days.' : '')) : '']; },
    genre: p => { const top = p.genres[0][1]; return [line('rw-small', 'Your favourite genre'), line('rw-huge', p.genres[0][0]), el('div', { class: 'rw-rows' }, ...p.genres.map(([g, n]) => el('div', {}, el('span', { text: g }), el('b', { text: n }), el('i', { style: 'width:' + n / top * 100 + '%' }))))]; },
    months: p => { const m = (i, how) => format(new Date(y, i, 1), { month: how }); return [line('rw-small', 'Your busiest month'), line('rw-huge', m(p.best, 'long')), line('rw-big hi', plural(p.most, 'movie')), el('div', { class: 'rw-months', 'aria-hidden': 'true' }, ...p.months.map((n, i) => el('span', { class: i === p.best ? 'on' : null }, el('i', { style: 'height:' + Math.max(3, n / p.most * 100) + '%' }), m(i, 'narrow'))))]; },
    person: p => [line('rw-small', p.role === 'actor' ? 'You kept running into' : 'Your most watched director'), line('rw-huge', p.name), line('rw-big hi', (p.role === 'actor' ? 'in ' : '') + plural(p.films.length, 'movie')), el('div', { class: 'rw-trio' }, ...p.films.slice(0, 3).map(poster))],
    longest: p => [line('rw-small', 'Your longest movie'), el('div', { class: 'rw-one' }, poster(p.film)), line('rw-big', p.film.title), line('rw-big hi', length(p.film.info.mins))],
    again: p => [line('rw-small', 'You couldn’t let go of'), el('div', { class: 'rw-one' }, poster(p.film)), line('rw-big', p.film.title), line('rw-big hi', 'Watched ' + times(p.times) + ' ' + when)],
    best: p => [line('rw-small', p.films.length > 1 ? 'The ones you loved most' : 'The one you loved most'), el('div', { class: 'rw-best n' + p.films.length }, ...p.films.map(m => el('div', {}, poster(m), el('b', { text: m.title }), el('span', { class: 'hi', text: stars(m) }))))],
    end: () => shareCard(y, sums)
  };
  const bars = el('div', { class: 'rw-bars', 'aria-hidden': 'true' }, ...pages.map(() => el('i', {}, el('u')))), stage = el('div', { class: 'rw-stage', role: 'status' }), shut = el('button', { class: 'glass round', 'aria-label': 'Close' }, icon('close'));
  const panel = el('div', { class: 'rewind', role: 'dialog', 'aria-modal': 'true', 'aria-label': name + ' in movies', tabindex: '-1' }, stage, bars, shut), node = el('div', { class: 'layer' }, panel), l = pushLayer(node, { close });
  let at = -1, clock = null, down = null, shift = 0;
  function close() {
    if (!layers.includes(l)) return;
    clock?.cancel();
    removeEventListener('keydown', keys); document.removeEventListener('visibilitychange', rest);
    dropLayer(l);
    move(panel, [{ transform: `translateY(${shift}px)`, opacity: 1 }, { transform: `translateY(${shift + 120}px)`, opacity: 0 }], 260).onfinish = () => node.remove();
  }
  function go(n) {
    if (n < 0) n = 0;
    if (n >= pages.length || n === at) { if (n === at) play(); return; }
    at = n;
    clock?.cancel(); clock = null;
    [...bars.children].forEach((b, i) => { b.className = i < n ? 'done' : ''; });
    const page = pages[n];
    panel.dataset.page = page.kind;
    stage.replaceChildren(el('div', { class: 'rw-page ' + page.kind }, ...draw[page.kind](page)));
    if (!calm.matches) [...stage.firstChild.children].forEach((c, i) => c.animate([{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'none' }], { duration: 600, delay: i * 130, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' }));
    play();
  }
  // The last page stays. With reduced motion, pages only turn with a tap.
  function play() {
    clock?.cancel(); clock = null;
    const u = bars.children[at].firstChild;
    if (pages[at].kind === 'end' || calm.matches) { bars.children[at].className = 'done'; return; }
    clock = u.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: PAGE_TIME, fill: 'forwards' });
    clock.onfinish = () => go(at + 1);
  }
  const keys = e => { if (layers.at(-1) !== l) return; if (e.key === 'ArrowRight') go(at + 1); if (e.key === 'ArrowLeft') go(at - 1); };
  const rest = () => document.hidden ? clock?.pause() : clock?.play();
  addEventListener('keydown', keys); document.addEventListener('visibilitychange', rest);
  // A short tap turns the page, holding stops the clock.
  stage.onpointerdown = e => { if (e.target.closest('button')) return; down = { x: e.clientX, y: e.clientY, t: Date.now() }; clock?.pause(); };
  stage.onpointerup = e => { const d = down; down = null; if (!d) return; if (Date.now() - d.t < 350 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) { tick(); go(e.clientX - panel.getBoundingClientRect().left < panel.offsetWidth * .33 ? at - 1 : at + 1); } else clock?.play(); };
  stage.onpointercancel = () => { down = null; clock?.play(); };
  shut.onclick = close;
  pull(panel, { scroller: () => stage, onMove: d => { shift = d; panel.style.transform = `translateY(${d}px)`; }, onEnd: out => { if (out) return close(); panel.style.transform = ''; move(panel, [{ transform: `translateY(${shift}px)` }, { transform: 'none' }], 380).onfinish = e => e.target.cancel(); shift = 0; clock?.play(); } });
  move(panel, [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], 380).onfinish = e => e.target.cancel();
  go(0);
  panel.focus({ preventScroll: true });
}

/* ---------- themes: each device keeps its own ---------- */
const THEMES = { midnight: 'Midnight', popcorn: 'Popcorn', ocean: 'Ocean', forest: 'Forest', velvet: 'Velvet', sunset: 'Sunset', noir: 'Noir', daylight: 'Daylight' };
const themeNow = () => THEMES[prefs.theme] ? prefs.theme : 'midnight';
function setTheme(name) {
  prefs.theme = name;
  keep();
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name=theme-color]').content = name === 'daylight' ? '#4b1fae' : getComputedStyle(document.body).backgroundColor;
}
function openThemes() {
  openSheet('Theme', box => {
    const grid = el('div', { class: 'themes' });
    const draw = () => { for (const b of grid.children) b.setAttribute('aria-pressed', b.dataset.pick === themeNow()); };
    grid.append(...Object.entries(THEMES).map(([k, name]) => el('button', { 'data-pick': k, onclick: () => { tick(); setTheme(k); draw(); } },
      el('span', { class: 'mini-app', 'data-theme': k, 'aria-hidden': 'true' }, el('b'), el('i'), el('i'), el('i'), el('u')), name)));
    draw();
    box.append(grid);
  });
}

/* ---------- settings, sync and backup ---------- */
function openSettings() {
  openSheet('Settings', (box, close) => {
    const row = (ic, label, run, side) => el('button', { class: 'line', onclick: run }, icon(ic), el('span', { text: label }), side || icon('next'));
    const version = el('p', { class: 'soft', style: 'font-size:13px;margin-top:10px' });
    globalThis.caches?.keys().then(k => { const v = k.map(x => x.match(/^my-movies-v(\d+)$/)?.[1]).filter(Boolean).sort((a, b) => b - a)[0]; if (v) version.textContent = 'Version ' + v + '. Popcorn also updates itself.'; }).catch(() => {});
    const fresh = el('span', { class: 'soft', role: 'status', text: '' });
    const look = () => checkUpdate(text => { fresh.textContent = text; }, close);
    const themeSide = el('span', { class: 'soft', text: THEMES[themeNow()] });
    const syncSide = el('span', { class: 'soft', text: '' });
    get(SYNC).then(me => { syncSide.textContent = me ? 'On' : 'Off'; });
    setTimeout(() => { layers.at(-1).again = () => { themeSide.textContent = THEMES[themeNow()]; }; });
    box.append(el('div', { class: 'group' }, row('theme', 'Theme', openThemes, themeSide)),
      el('div', { class: 'group' }, row('sync', 'Sync your devices', openSync, syncSide)),
      el('div', { class: 'group' }, row('share', 'Save a backup', backup), row('back', 'Bring back a backup', () => restore(close))),
      el('div', { class: 'group' }, row('again', 'Check for updates', look, fresh)),
      el('p', { class: 'soft', style: 'font-size:13px;line-height:1.45', text: 'Your movies and series are stored on this device. Syncing covers movies only; a backup has both. Posters, ratings and details come from Cinemeta, using IMDb ratings. Only the title you search for is sent.' }), version);
  });
}
// Asks the website for a newer version now. Anything new is fetched whole, then opened as soon as Settings is closed.
let checking = false;
async function checkUpdate(say, close) {
  if (checking) return;
  checking = true;
  tick();
  say('Checking…');
  try {
    if (!navigator.onLine) throw Error('offline');
    const r = reg || await navigator.serviceWorker?.getRegistration();
    if (!r) throw Error('no service worker');
    await Promise.all([r.update(), pause(500)]);
    const next = r.installing || r.waiting;
    if (next) {
      say('Updating…');
      await new Promise((ok, no) => { const at = () => next.state === 'activated' ? ok() : next.state === 'redundant' && no(Error('update failed')); next.addEventListener('statechange', at); at(); setTimeout(() => no(Error('too slow')), 60000); });
      newVersion ||= setInterval(renew, 500);
    }
    if (newVersion) { lastTouch = 0; say('Updating…'); return close(); }
    say('Up to date');
  } catch (e) {
    console.error(e);
    say(navigator.onLine ? 'Try again' : 'No internet');
  } finally { checking = false; }
}
function restore(done) {
  const file = $('restore');
  file.onchange = async () => {
    const f = file.files[0]; file.value = '';
    if (!f) return;
    let list, goal, battle, series;
    try { const t = await f.text(); list = readBackup(t); series = readShows(t); ({ goal, battle } = JSON.parse(t)); } catch { return toast('That file isn’t a Popcorn backup.'); }
    if (!prefs.battle && readBattle(battle)) { prefs.battle = readBattle(battle); keep(); }
    if (!prefs.goal && Number.isInteger(goal) && goal > 0 && goal < 1000) { prefs.goal = goal; keep(); }
    const have = new Set(movies.flatMap(m => [m.id, norm(m.title)])), add = list.filter(m => !have.has(m.id) && !have.has(norm(m.title))), newShows = series.filter(x => !byShow(x.id));
    if (await guard(async () => { if (newShows.length) { await showStore('readwrite', s => { let q; for (const x of newShows) q = s.put({ ...x, at: 0 }); return q; }); await readAllShows(); } if (add.length) await store('readwrite', s => { let q; for (const m of add) q = s.put({ ...m, dirty: crypto.randomUUID() }); return q; }); await saved(); })) { done?.(); toast(add.length || newShows.length ? [add.length && plural(add.length, 'movie'), newShows.length && newShows.length + ' series'].filter(Boolean).join(' and ') + ' brought back' : 'Everything in that backup is already here.'); fill(); }
  };
  file.click();
}
async function backup() {
  const name = 'popcorn-' + isoDay(Date.now()) + '.json';
  const f = new File([JSON.stringify({ app: 'my-movies', made: Date.now(), goal: prefs.goal || undefined, battle: prefs.battle, series: shows.map(({ id, title, added, poster, done }) => ({ id, title, added, poster, done })), movies: movies.map(({ id, title, watchedAt, photo, added, extra }) => ({ id, title, watchedAt, photo, added, extra })) })], name, { type: 'application/json' });
  try {
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) return await navigator.share({ files: [f] });
    const url = URL.createObjectURL(f);
    el('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) { if (e.name !== 'AbortError') { console.error(e); toast('The backup didn’t save. Please try again.'); } }
}
function openSync() {
  openSheet('Sync your devices', box => {
    const err = el('p', { class: 'err', role: 'alert' });
    const attempt = async (b, run) => { b.disabled = true; err.textContent = ''; try { await run(); await draw(); } catch (e) { console.error(e); err.textContent = e.known ? e.message : 'Can’t connect. Check your internet and try again.'; } finally { b.disabled = false; } };
    async function draw() {
      const me = await get(SYNC);
      if (me) {
        const code = me.code.match(/.{4}/g).join('-'), copy = el('button', { class: 'btn white', text: 'Copy code' }), stop = el('button', { class: 'btn danger', text: 'Stop here' }), state = el('p', { id: 'syncState', class: 'soft', role: 'status', text: syncText });
        copy.onclick = async () => { try { await navigator.clipboard.writeText(code); state.textContent = 'Code copied.'; } catch { state.textContent = 'Can’t copy here. Select the code instead.'; } };
        stop.onclick = () => attempt(stop, async () => { await store('readwrite', s => s.delete(SYNC)); sync(); });
        box.replaceChildren(el('p', { text: 'On your other device, open Popcorn, then Settings, then Sync, and enter this code:' }), el('output', { class: 'code', text: code }), el('p', { class: 'soft', text: 'Keep it private. Anyone with this code can see and change your list.' }), state, err, el('div', { class: 'acts', style: 'margin-top:16px' }, copy, stop));
        sync();
      } else {
        const start = el('button', { class: 'btn white wide', text: 'Start syncing' }), code = el('input', { autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '40', placeholder: 'XXXX-XXXX-XXXX-XXXX' }), use = el('button', { class: 'btn wide', text: 'Use this code' });
        start.onclick = () => attempt(start, async () => {
          const c = [...crypto.getRandomValues(new Uint8Array(16))].map(b => '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[b & 31]).join('');
          await syncApi('/create', { code: c });
          await link(c);
        });
        const join = el('form', { style: 'margin-top:26px' }, el('label', { class: 'field' }, 'Already have a code?', code), use);
        join.onsubmit = e => { e.preventDefault(); attempt(use, async () => {
          const c = code.value.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
          if (c.length !== 16) throw Object.assign(Error('The code has 16 letters and numbers.'), { known: true });
          await syncApi('/sync', { code: c, since: Number.MAX_SAFE_INTEGER, changes: [] });
          await link(c);
        }); };
        box.replaceChildren(el('p', { class: 'soft', style: 'margin-bottom:16px', text: 'Keep the same list on your phone and laptop. Start on one device, then enter its code on the other.' }), start, join, err);
      }
    }
    draw().catch(console.error);
  });
}

/* ---------- buttons of the main screen ---------- */
$('search').onclick = $('emptyAdd').onclick = $('showAdd').onclick = openSearch;
$('settings').onclick = openSettings;
$('emptyRestore').onclick = () => restore();
$('heroOpen').onclick = () => openMovie({ id: upNext.id }, $('heroOpen'));
hold($('heroOpen'), () => movieMenu({ id: upNext.id }, $('heroOpen')));
$('heroDone').onclick = () => askWatched(upNext.id);
$('heroSwap').onclick = () => chooseNext(arrange(movies.filter(m => !m.watchedAt && !wait(m.info))).map(m => ({ id: m.id, title: m.title, pic: m.photo || m.info?.poster || m.poster, line: [m.info?.year, length(m.info?.mins), m.info?.genres[0]].filter(Boolean).join(' · ') })), pin);
$('heroPick').onclick = () => { tick(); openPick(); };
$('sort').onclick = () => openMenu($('sort'), Object.entries(SORTS).map(([k, label]) => ({ label, on: (prefs.sort || 'added') === k, icon: 'sort', run: () => { prefs.sort = k; keep(); render(); } })));

/* ---------- keyboard: sheets sit on top of it ---------- */
const vv = window.visualViewport, root = document.documentElement, typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
function fit() {
  const covered = vv.scale > 1.01 ? 0 : Math.round(innerHeight - vv.height - vv.offsetTop);
  if (covered < 80) { root.style.removeProperty('--kb'); root.style.removeProperty('--seen'); return; }
  root.style.setProperty('--kb', covered + 'px');
  root.style.setProperty('--seen', Math.round(vv.height) + 'px');
  if (typing()) document.activeElement.scrollIntoView({ block: 'nearest' });
}
vv?.addEventListener('resize', fit);
vv?.addEventListener('scroll', fit);
document.addEventListener('focusout', () => setTimeout(() => { if (!typing()) scrollTo(0, 0); }, 60));
// iPhone fault (WebKit bug 297779): after the keyboard closes, the bottom bar can stay where the keyboard was.
if (vv && /iPhone/.test(navigator.userAgent) && root.classList.contains('installed')) {
  const full = {};
  let timer, stuck = 0;
  const tall = () => full[innerWidth] = Math.max(full[innerWidth] || 0, innerHeight);
  const set = px => { stuck = px; if (px) root.style.setProperty('--stuck', px + 'px'); else root.style.removeProperty('--stuck'); };
  const check = second => {
    if (typing() || vv.scale > 1.05 || layers.length) return;
    const g = Math.round(tall() - ($('app').getBoundingClientRect().bottom - vv.offsetTop));
    if (g < 40 || g > tall() * .7) return stuck && set(0);
    if (second) return set(g);
    const at = pages[tab].scrollTop;
    $('app').style.display = 'none'; void $('app').offsetHeight; $('app').style.display = '';
    pages[tab].scrollTop = at;
    scrollTo(0, 1); scrollTo(0, 0);
    timer = setTimeout(() => check(true), 250);
  };
  const soon = ms => { clearTimeout(timer); timer = setTimeout(check, ms); };
  tall();
  document.addEventListener('focusin', () => { if (typing()) { clearTimeout(timer); set(0); } });
  document.addEventListener('focusout', () => soon(500));
  vv.addEventListener('resize', () => soon(350));
}
for (const n of ['gesturestart', 'contextmenu']) document.addEventListener(n, e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.preventDefault(); });

/* ---------- start, keep fresh, and update by itself ---------- */
// While nobody is touching the app, the other tabs get ready, so the first visit to each is as quick as the next ones.
const quiet = async () => { do await pause(250); while (Date.now() - lastTouch < 700 || layers.length || document.hidden); };
async function warm() {
  if (calm.matches || !CSS.supports('content-visibility', 'hidden')) return;
  await pause(900);
  await quiet();
  for (const [p, fill] of [[pages.seen], [pages.discover, navigator.onLine && discover]]) {
    // Laid out for a moment, unseen, and then kept that way by `content-visibility`.
    p.classList.add('warm');
    if (fill) await fill();
    await pause(200);
    p.classList.remove('warm');
  }
}
let reg = null, newVersion = 0, lastTouch = 0;
const wake = () => { if (document.hidden) return renew(); formats.clear(); refresh().then(fill).then(tellReleased).catch(console.error); sync(); reg?.update().catch(() => {}); };
document.addEventListener('visibilitychange', wake);
window.addEventListener('online', wake);
setInterval(() => { if (!document.hidden) sync(); }, 30000);
// Discover keeps itself fresh while it is open, and when the app is opened again.
const freshLists = () => { if (document.hidden || !navigator.onLine) return; if (tab === 'discover') discover(); else if (tab === 'series' && half === 'find') discoverShows(); };
document.addEventListener('visibilitychange', freshLists);
setInterval(freshLists, 10 * 60000);
// Looks for a new version on coming back (wake) and every minute while the app stays open.
setInterval(() => { if (!document.hidden && navigator.onLine) reg?.update().catch(() => {}); }, 60000);
window.addEventListener('pageshow', e => { if (e.persisted) wake(); });
for (const n of ['touchstart', 'touchmove', 'pointerdown', 'scroll']) document.addEventListener(n, () => { lastTouch = Date.now(); }, { passive: true, capture: true });
// A new version loads as soon as nothing is going on: nothing open, no Undo waiting, no finger on the page.
function renew() {
  if (!newVersion || layers.length || $('toast').classList.contains('show') || typing() || filling || (!document.hidden && Date.now() - lastTouch < 1500)) return;
  clearInterval(newVersion); newVersion = 0;
  try { sessionStorage.setItem('my-movies.tab', JSON.stringify({ tab, half, top: pages[tab].scrollTop })); } catch { /* opens on My List */ }
  location.reload();
}
if (navigator.serviceWorker) {
  let had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(r => { reg = r; }).catch(console.error);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !newVersion) { newVersion = setInterval(renew, 500); renew(); } had = true; });
}
readAllShows().catch(console.error).then(refresh).then(() => {
  ready = true;
  $('search').disabled = false;
  render();
  try {
    // Just updated: back to the same place, with a word about it.
    const was = JSON.parse(sessionStorage.getItem('my-movies.tab'));
    sessionStorage.removeItem('my-movies.tab');
    if (was) {
      if (was.half === 'find') half = 'find';
      if (pages[was.tab] && was.tab !== tab) show(was.tab);
      pages[tab].scrollTop = was.top || 0;
      toast('Popcorn just updated');
    }
  } catch { /* stay on My List */ }
  sync();
  fill().then(tellReleased);
  warm().catch(console.error);
}).catch(e => { console.error(e); ready = true; render(); $('emptyHead').textContent = 'This browser can’t save movies'; $('emptyText').textContent = 'Private browsing may be on.'; });
