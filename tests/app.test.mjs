// The app in a phone-size browser with a stand-in for the movie library. Run: node --test tests/   (needs Playwright)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { service } from '../sync/local.mjs';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const root = path.join(import.meta.dirname, '..'), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
let browser, server, url;
test.before(async () => {
  server = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0].replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(d); }); });
  await new Promise(go => server.listen(0, go)); url = `http://localhost:${server.address().port}/`;
  browser = await chromium.launch();
});
test.after(async () => { await browser.close(); server.close(); });

const G = ['Comedy', 'Drama', 'Thriller', 'Horror', 'Romance'];
const LIB = ['Heat', 'Inception', 'Amélie', 'Dune', 'Up', 'Parasite', 'Alien', 'Arrival', 'Her', 'Jaws', 'Coco', 'Rocky', 'Whiplash', 'Memento'].map((name, i) => {
  const id = 'tt' + (1000001 + i);
  return { id, name, releaseInfo: String(1990 + i), poster: `https://images.metahub.space/poster/small/${id}/img`, background: `https://images.metahub.space/background/medium/${id}/img`, description: 'A story about ' + name + '. '.repeat(3), runtime: 90 + i * 7 + ' min', genres: [G[i % 5], G[(i + 2) % 5]], imdbRating: '8.1', cast: ['One Actor', 'Two Actor'], director: ['Dir ' + i % 3], trailerStreams: [{ ytId: 'abcdefghi' + i }] };
});
const SOON = { id: 'tt2000001', name: 'Shrek 5', releaseInfo: '2099', released: '2099-06-30T00:00:00.000Z', poster: 'https://images.metahub.space/poster/small/tt2000001/img', runtime: '100 min', genres: ['Comedy'], description: 'Swamp.' };
LIB.push(SOON);
const ep = (season, episode, released, name) => ({ season, episode, released, name });
const SHOW = { id: 'tt3000001', name: 'Severance', releaseInfo: '2022–', status: 'Continuing', runtime: '50 min', genres: ['Drama'], poster: 'https://images.metahub.space/poster/small/tt3000001/img', videos: [ep(0, 1, '2022-01-01', 'Special'), ep(1, 1, '2022-02-18', 'Good News'), ep(1, 2, '2022-02-18', 'Half Loop'), ep(2, 1, '2025-01-17', 'Hello'), ep(2, 2, '2099-01-01', 'Later')] };
const OTHER = { id: 'tt3000002', name: 'Sherlock', releaseInfo: '2010', genres: ['Crime'], poster: 'https://images.metahub.space/poster/small/tt3000002/img' };
const SEED = { movie: [{ id: 'tt2000001', name: 'Shrek 5', year: '2099', out: '', poster: SOON.poster }, { id: 'tt2000009', name: 'Long out', year: '2020', out: '2020-01-01', poster: SOON.poster }], series: [] };
const NEXT = { id: 'tt3000003', name: 'The Pitt', releaseInfo: '2025–', status: 'Continuing', genres: ['Drama'], poster: 'https://images.metahub.space/poster/small/tt3000003/img', videos: [ep(1, 1, '2025-01-09', 'One'), ep(2, 1, '2099-03-08T23:00:00.000Z', 'Back'), ep(2, 2, '2099-03-15', 'More')] };
const COMET = { ...SOON, id: 'tt2000002', name: 'Comet', released: '2099-01-02T00:00:00.000Z' };
const DUNE2 = { ...LIB[3], id: 'tt2000004', name: 'Dune: Part Two', releaseInfo: '2024', genres: ['Drama'] }, HEAT2 = { ...LIB[0], id: 'tt2000005', name: 'Heat: The Return', releaseInfo: '2025' }, STRANGER = { ...LIB[0], id: 'tt2000006', name: 'Heat 3', releaseInfo: '2012', cast: ['Nobody'], director: ['No one'] };
const PARTS = [DUNE2, HEAT2, STRANGER];
const svg = id => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="hsl(${id % 14 * 26} 55% 35%)"/><circle cx="130" cy="120" r="70" fill="hsl(${id % 14 * 26 + 50} 70% 60%)"/></svg>`;
async function open({ saved = [], online = true, ctx, sync } = {}) {
  ctx ??= await browser.newContext({ ...devices['iPhone 15'], timezoneId: 'Africa/Cairo', serviceWorkers: 'block', reducedMotion: 'reduce' });
  const page = await ctx.newPage(); page.errors = []; page.setDefaultTimeout(5000); page.online = online; page.asked = [];
  page.on('pageerror', e => page.errors.push(e.message));
  await ctx.route('**/coming.json', r => r.fulfill({ json: SEED }));
  await ctx.route(/^https:/, async r => {
    const u = new URL(r.request().url()), headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (!page.online) return r.abort();
    if (u.hostname === 'images.metahub.space') return r.fulfill({ contentType: 'image/svg+xml', headers, body: svg(+u.pathname.match(/tt(\d+)/)[1]) });
    if (u.hostname === 'v3-cinemeta.strem.io') {
      const p = decodeURIComponent(u.pathname); page.asked.push(p);
      if (p === '/meta/series/tt3000003.json') return r.fulfill({ headers, json: { meta: NEXT } });
      if (p === '/catalog/series/top/skip=50.json') return r.fulfill({ headers, json: { metas: [{ ...NEXT, videos: [] }] } });
      if (p === '/meta/movie/tt2000002.json') return r.fulfill({ headers, json: { meta: COMET } });
      if (p.includes('/series/')) return r.fulfill({ headers, json: p.includes('/meta/') ? { meta: SHOW } : { metas: p.includes('genre=Crime') ? (p.includes('skip') ? [] : [OTHER]) : [{ ...SHOW, videos: undefined }, OTHER] } });
      const other = PARTS.find(f => p === `/meta/movie/${f.id}.json`); if (other) return r.fulfill({ headers, json: { meta: other } });
      if (p.includes('search=heat.json')) return r.fulfill({ headers, json: { metas: [LIB[0], HEAT2, STRANGER] } });
      const one = p.match(/meta\/movie\/(tt\d+)/), q = p.match(/search=(.*)\.json/), g = p.match(/genre=([A-Z][\w-]+)(?:&skip=(\d+))?/);
      const list = q ? LIB.filter(f => f.name.toLowerCase().includes(q[1].toLowerCase())).map(({ id, name, releaseInfo, poster }) => ({ id, name, releaseInfo, poster })) : g ? (g[2] ? [] : LIB.filter(f => f.genres.includes(g[1]))) : LIB;
      return r.fulfill({ headers, json: one ? { meta: LIB.find(f => f.id === one[1]) } : { metas: list } });
    }
    if (u.hostname === 'query.wikidata.org') {
      const ask = u.searchParams.get('query'), row = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { value: String(v) }])), answer = all => r.fulfill({ headers, json: { results: { bindings: all.map(row) } } });
      if (ask.includes('wdt:P725') && !page.noWiki) { page.asked.push('person'); return answer([
        { i: 'tt1000001', name: 'Heat', day: '1995-12-15T00:00:00Z', links: 60, roles: 'a', kinds: 'Q11424' }, { i: 'tt5000001', name: 'Serpico', day: '1973-12-05T00:00:00Z', links: 42, roles: 'a', kinds: 'Q11424' }, { i: 'tt5000002', name: 'Insomnia', day: '2002-01-01T00:00:00Z', links: 50, roles: 'a', kinds: 'Q11424' },
        { i: 'tt5000003', name: 'Heat 9', day: '2099-05-01T00:00:00Z', links: 9, roles: 'a', kinds: 'Q18011172' }, { i: 'tt5000004', name: 'Some Series', day: '2020-01-01T00:00:00Z', links: 30, roles: 'a', kinds: 'Q5398426' }]); }
      if (ask.includes('VALUES ?id {') && !page.noWiki) { page.asked.push('groups'); return answer(ask.includes('tt1000004') ? [{ id: 'tt1000004', s: 'own', g: 'tt1000004' }, { id: 'tt1000004', s: 'own', g: 'tt2000004' }] : []); }
      if (u.search.includes('P156') && !page.noWiki) { page.asked.push('parts'); const t = id => ({ id: { value: id }, s: { value: 'own' } }); return r.fulfill({ headers, json: { results: { bindings: /tt1000004\b/.test(u.search) ? [{ id: { value: 'tt2000004' }, n: { value: '1' } }, t('tt1000004'), t('tt2000004')] : [] } } }); }
      page.asked.push('wikidata'); return page.noWiki ? r.abort() : r.fulfill({ headers, json: { results: { bindings: [{ id: { value: 'tt2000002' }, egypt: { value: '2099-01-05T00:00:00Z' } }, { id: { value: 'nonsense' } }] } } }); }
    if (u.hostname.startsWith('my-movies-sync') && sync) {
      if (r.request().method() === 'OPTIONS') return r.fulfill({ headers });
      const a = await sync(new Request('http://x' + u.pathname, { method: 'POST', body: r.request().postData() }));
      return r.fulfill({ status: a.status, headers, contentType: 'application/json', body: await a.text() });
    }
    return r.abort();
  });
  if (saved.length) {
    await page.goto(url + 'popcorn-192.png');
    await page.evaluate(list => new Promise(ok => { const q = indexedDB.open('my-movies', 1); q.onupgradeneeded = () => q.result.createObjectStore('movies', { keyPath: 'id' }); q.onsuccess = () => { const t = q.result.transaction('movies', 'readwrite'); for (const m of list) t.objectStore('movies').put(m); t.oncomplete = () => { q.result.close(); ok(); }; }; }), saved);
  }
  await page.goto(url);
  await page.waitForSelector('#search:enabled');
  page.db = () => page.evaluate(() => new Promise(ok => { const q = indexedDB.open('my-movies', 1); q.onsuccess = () => { const g = q.result.transaction('movies').objectStore('movies').getAll(); g.onsuccess = () => { q.result.close(); ok(g.result); }; }; }));
  page.done = async () => { assert.deepEqual(page.errors, []); await ctx.close(); };
  return page;
}
// A movie exactly as the earlier version of the app saved it.
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const old = (title, n, more) => ({ id: 'old-' + n, title, added: 1000 + n, watchedAt: null, photo: null, dirty: null, ...more });
const finger = (p, sel, from, to, steps = 8) => p.evaluate(async ([sel, a, b, steps]) => {
  const n = document.querySelector(sel), r = n.getBoundingClientRect();
  const fire = (type, x, y) => { const t = new Touch({ identifier: 1, target: n, clientX: r.left + x, clientY: r.top + y }); n.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })); };
  fire('touchstart', ...a); for (let i = 1; i <= steps; i++) { await new Promise(requestAnimationFrame); fire('touchmove', a[0] + (b[0] - a[0]) * i / steps, a[1] + (b[1] - a[1]) * i / steps); } fire('touchend', ...b);
}, [sel, from, to, steps]);
const until = async (fn, what) => { for (let i = 0; i < 60; i++) { if (await fn()) return; await new Promise(r => setTimeout(r, 50)); } assert.fail('never happened: ' + what); };

test('movies saved by the earlier version stay, and get their details', async () => {
  const p = await open({ saved: [old('Heat', 1, { photo: PHOTO }), old('My cousin’s film', 2, { photo: PHOTO }), old('Up', 3, { watchedAt: Date.UTC(2026, 11, 20) })] });
  assert.equal(await p.innerText('#heroTitle'), 'My cousin’s film');
  await until(async () => (await p.db()).filter(m => m.info).length === 2, 'details');
  const db = await p.db(), heat = db.find(m => m.title === 'Heat');
  assert.equal(db.length, 3); assert.equal(heat.photo, PHOTO); assert.equal(heat.added, 1001); assert.equal(heat.extra.imdb, 'tt1000001');
  assert.equal(db.find(m => m.id === 'old-2').photo, PHOTO);
  assert.match(await p.innerText('#todo'), /1990 · 1h 30m/);
  await p.click('[data-tab=seen]'); assert.match(await p.textContent('#seen'), /December 2026/);
  await p.done();
});
test('search, one tap to add, Undo', async () => {
  const p = await open();
  assert.match(await p.innerText('#empty'), /What do you want to watch/);
  await p.click('#search'); await p.keyboard.type('incep');
  await p.click('.hit[data-film=tt1000002] .quick');
  await p.waitForSelector('.hit[data-film=tt1000002] .quick[aria-label="On your list"]');
  await until(async () => (await p.db())[0]?.info?.mins === 97, 'length');
  await p.click('.find-top .text-btn'); assert.equal(await p.innerText('#heroTitle'), 'Inception');
  await p.click('#undo'); await p.waitForSelector('#empty:visible');
  await p.done();
});
test('a movie nobody knows can be added by hand', async () => {
  const p = await open();
  await p.click('#search'); await p.keyboard.type('فيلم ماما');
  await p.click('.hit .tile:has-text("myself")');
  assert.equal(await p.inputValue('.sheet input'), 'فيلم ماما');
  await p.click('.sheet .btn.wide'); await p.waitForSelector('#hero:visible');
  assert.equal(await p.innerText('#heroTitle'), 'فيلم ماما');
  await p.done();
});
test('movie page: watched, stars, note, date', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  await p.click('#heroOpen'); await p.waitForSelector('.about');
  await p.click('.acts .btn.white'); await p.click('.sheet .line:has-text("Today")'); await p.waitForSelector('.rate');
  await p.locator('.rate').scrollIntoViewIfNeeded(); const b = await p.locator('.rate .stars').boundingBox();
  await p.mouse.click(b.x + b.width * .69, b.y + b.height / 2);
  await p.fill('.note-in', 'So good'); await p.fill('.line input', '2026-12-25');
  await p.click('.top-x.l');
  await until(async () => { const m = (await p.db())[0]; return m.extra.rating === 3.5 && m.extra.note === 'So good' && new Date(m.watchedAt).getDate() === 25; }, 'saved rating, note, date');
  await p.waitForSelector('.detail', { state: 'detached' });
  await p.click('#undo').catch(() => {});
  await p.done();
});
test('pull down closes the movie page, a small pull does not, neither does scrolling', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  await p.click('#heroOpen'); await p.waitForSelector('.about');
  await finger(p, '.detail', [150, 200], [150, 240], 40); await p.waitForTimeout(80); assert.equal(await p.locator('.detail').count(), 1);
  await finger(p, '.detail', [150, 400], [150, 100]); await p.waitForTimeout(80); assert.equal(await p.locator('.detail').count(), 1);
  await finger(p, '.detail', [150, 200], [150, 420]); await p.waitForTimeout(120); assert.equal(await p.locator('.detail').count(), 0);
  await p.click('#heroOpen'); await finger(p, '.detail', [6, 300], [200, 310]); await p.waitForTimeout(120); assert.equal(await p.locator('.detail').count(), 0);
  await p.click('#settings'); await finger(p, '.sheet', [150, 60], [150, 260]); await p.waitForTimeout(120); assert.equal(await p.locator('.sheet').count(), 0);
  assert.equal(await p.evaluate(() => document.getElementById('app').hasAttribute('aria-hidden')), false);
  await p.done();
});
test('press and hold opens the menu, a swipe does not', async () => {
  const p = await open({ saved: [old('Heat', 1), old('Up', 2), old('Jaws', 3)] });
  await finger(p, '#todo .tile', [40, 60], [40, 10], 3); await p.waitForTimeout(500); assert.equal(await p.locator('.menu').count(), 0);
  await p.evaluate(() => { const n = document.querySelector('#todo .tile'), t = new Touch({ identifier: 1, target: n, clientX: 60, clientY: 500 }); n.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [t], changedTouches: [t] })); });
  await p.waitForSelector('.menu'); await p.click('.menu button:has-text("Watch next")');
  await until(async () => await p.innerText('#heroTitle') === 'Up', 'pinned on top');
  await p.done();
});
test('pick for me lands on a movie from the list; a mood narrows it', async () => {
  const p = await open({ saved: [old('Heat', 1), old('Inception', 2), old('Dune', 3)] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  await p.click('#heroPick'); await p.click('.chip:has-text("Scare me")'); await p.waitForSelector('.won b');
  assert.ok(['Inception', 'Dune'].includes(await p.innerText('.won b')), 'a horror film'); const name = await p.innerText('.won b');
  await p.click('.sheet .acts .white'); await p.waitForSelector('.detail'); assert.equal(await p.innerText('.detail .name'), name);
  await p.done();
});
test('discover, genres, similar films, numbers, sorting', async () => {
  const p = await open({ saved: [old('Heat', 1, { watchedAt: Date.UTC(2026, 11, 20), extra: { rating: 4 } }), old('Up', 2), old('Her', 3), old('Alien', 4)] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  assert.match(await p.innerText('#statsBtn'), /2 hours/); await p.click('#statsBtn'); await p.waitForSelector('.nums'); await p.keyboard.press('Escape');
  await p.click('#sort'); await p.click('.menu button:has-text("A to Z")'); assert.match(await p.innerText('#todo'), /^Her[\s\S]*Up/);
  await p.click('[data-tab=discover]'); await p.waitForSelector('.shelf h2:has-text("Because of what you like")');
  await p.click('#filmGenres .chip:has-text("Horror")'); await p.waitForSelector('#filmGrid .card'); assert.ok(await p.locator('#filmGrid .card').count() >= 4);
  await p.click('#filmGrid .tile >> nth=0'); await p.waitForSelector('.detail .shelf .card'); await p.keyboard.press('Escape');
  await p.click('[data-tab=seen]'); await p.click('#statsCard'); assert.match(await p.innerText('.nums'), /1\s*movie\s*2\s*hours\s*4\.0/i); assert.equal(await p.locator('.bars').count(), 0); await p.click('.sheet .chip:has-text("2026")'); assert.match(await p.innerText('.nums'), /1\s*movie/); assert.equal(await p.locator('.bars').count(), 1);
  const behind = async (from, title) => { await p.click(from); const s = p.locator('.sheet').last(); assert.match(await s.locator('h2').innerText(), title); assert.match(await s.innerText(), /Heat/); assert.doesNotMatch(await s.innerText(), /Alien/); await p.keyboard.press('Escape'); await until(async () => await p.locator('.sheet').count() === 1, 'list closed'); };
  await behind('.bars button:not(:disabled)', /December 2026/); await behind('.nums button >> nth=0', /Watched, 2026/); await behind('.nums button >> nth=1', /Longest/); await behind('.nums button >> nth=2', /stars/);
  const genre = p.locator('.sheet h3:has-text("genres") + .group .line >> nth=0'); await genre.click(); await p.locator('.sheet').last().locator('.hit .tile').click(); await p.waitForSelector('.detail'); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await p.done();
});
test('the popcorn time follows the year chosen in the stats', async () => {
  const p = await open({ saved: [old('Heat', 1, { watchedAt: Date.UTC(2027, 0, 1, 12) }), old('Up', 2, { watchedAt: Date.UTC(2026, 5, 1) }), old('Alien', 3, { watchedAt: 1 }), old('Her', 4)] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  const time = () => p.innerText('#statsBtn'), all = await time(); assert.doesNotMatch(all, / in /);
  await p.click('#statsBtn'); await p.click('.sheet .chip:has-text("2027")');
  const hours = (await p.innerText('.nums button >> nth=1')).match(/\d+/)[0]; assert.match(await time(), new RegExp('\\b' + hours + ' hours? in 2027')); assert.ok(parseInt(all.match(/\d+/)[0]) > +hours);
  await p.reload(); await p.waitForSelector('#statsBtn:visible'); assert.match(await time(), /in 2027/);
  await p.click('#statsBtn'); await p.click('.sheet .chip:has-text("All time")'); assert.equal(await time(), all);
  await p.done();
});
test('a second viewing counts twice and the first day stays', async () => {
  const p = await open({ saved: [old('Heat', 1, { watchedAt: Date.UTC(2026, 11, 20, 12) })] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  await p.click('[data-tab=seen]'); await p.click('#seen .tile'); await p.click('.acts .btn:has-text("Watched again")'); await p.click('.sheet .line:has-text("Today")');
  await until(async () => (await p.db())[0].extra.seen?.length === 1, 'earlier day kept'); await until(async () => /Also watched[\s\S]*Dec 20, 2026/.test(await p.innerText('.detail')), 'the earlier day is shown');
  await p.click('.acts .btn:has-text("Watch later")'); await until(async () => { const m = (await p.db())[0]; return m.watchedAt === null && m.extra.seen.length === 2; }, 'on My List, days kept');
  await p.click('.detail .top-x.l'); await p.waitForSelector('.detail', { state: 'detached' });
  assert.match(await p.innerText('#statsCard'), /2 movies, 3 hours/);
  await p.click('#undo'); await until(async () => (await p.db())[0].watchedAt, 'undone'); assert.match(await p.textContent('#seen'), /Watched twice/);
  await p.done();
});
test('a yearly goal and the card to share', async () => {
  const p = await open({ saved: [old('Heat', 1, { watchedAt: Date.now(), extra: { rating: 5 } }), old('Up', 2)] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  await p.click('[data-tab=seen]'); await p.click('#goalCard'); await p.click('.sheet .btn:has-text("−10")'); await p.click('.sheet .btn:has-text("Save goal")');
  assert.match(await p.innerText('#goalCard'), /1 of 40 movies/);
  await p.reload(); await p.click('[data-tab=seen]'); assert.match(await p.innerText('#goalCard'), /1 of 40 movies/);
  await p.click('#goalCard'); await p.waitForSelector('.sheet .hit'); assert.equal(await p.locator('.sheet .hit').count(), 1); assert.match(await p.innerText('.sheet'), /1 of 40[\s\S]*Heat[\s\S]*Watched /);
  await p.click('.sheet .hit .tile'); await p.waitForSelector('.detail'); await p.click('.detail .top-x.l'); await p.waitForSelector('.detail', { state: 'detached' });
  await p.click('.sheet .chip:has-text("Change goal")'); await p.click('.sheet .btn:has-text("+1") >> nth=0'); await p.click('.sheet .btn:has-text("Save goal")'); await until(async () => /1 of 41 movies/.test(await p.innerText('#goalCard')), 'goal changed'); await p.waitForSelector('.sheet', { state: 'detached' });
  await p.click('#statsCard'); await p.click('.sheet .btn.wide'); await p.waitForSelector('.rewind'); for (let i = 0; i < 12 && !await p.locator('.rw-page.end').count(); i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(40); } await p.waitForSelector('.year-card[src^="data:image/png"]');
  const got = p.waitForEvent('download'); await p.locator('.rw-page .btn:has-text("Share")').click(); assert.match((await got).suggestedFilename(), /^popcorn-.*png$/);
  await p.done();
});
test('the year in review turns with a tap, says what is true, and closes', async () => {
  const at = (m, d) => new Date(2026, m, d, 12).getTime(), p = await open({ saved: [old('Heat', 1, { watchedAt: at(2, 1), extra: { rating: 5 } }), old('Up', 2, { watchedAt: at(2, 9), extra: { rating: 4, seen: [at(1, 2)] } }), old('Her', 3, { watchedAt: at(6, 1) }), old('Dune', 4, { watchedAt: Date.now() })] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  await p.click('[data-tab=seen]'); await p.waitForSelector('#lookBack:visible'); await p.click('#statsCard'); await p.click('.sheet .chip:has-text("2026")'); await p.click('.sheet .btn:has-text("Your 2026 in movies")');
  const text = async () => (await p.innerText('.rw-page')).replace(/\s+/g, ' ').trim(), box = await p.locator('.rewind').boundingBox(), tap = x => p.mouse.click(box.x + box.width * x, box.y + box.height / 2), kind = k => p.waitForSelector('.rw-page.' + k);
  assert.match(await text(), /Your 2026 in movies/); await tap(.8); await kind('time'); assert.match(await text(), /4 movies/); await tap(.8); await kind('genre'); await tap(.1); await kind('time'); await tap(.8); await tap(.8);
  await kind('months'); assert.match(await text(), /busiest month March 2 movies/); await tap(.8); await kind('person'); assert.match(await text(), /One Actor in 3 movies/); await tap(.8); await kind('longest'); await tap(.8); await kind('again'); assert.match(await text(), /Up Watched twice in 2026/);
  await tap(.8); await kind('best'); assert.match(await text(), /Heat 5 ★.*Up 4 ★/); await tap(.8); await kind('end'); await p.waitForSelector('.rw-page .btn:enabled'); await tap(.8); await kind('end');
  await p.click('.rewind [aria-label=Close]'); await p.waitForSelector('.rewind', { state: 'detached' }); await p.waitForSelector('.sheet');
  await p.done();
});
test('the diary shows posters on their days', async () => {
  const at = d => new Date(2026, 10, d, 12).getTime(), p = await open({ saved: [old('Heat', 1, { watchedAt: at(3), extra: { rating: 5 } }), old('Up', 2, { watchedAt: at(9) }), old('Her', 3, { watchedAt: at(9) }), old('Dune', 4, { watchedAt: 1 })] });
  await p.click('[data-tab=seen]'); await p.click('#diaryBtn'); await p.waitForSelector('.dy'); await until(async () => /November 2026\s+3 movies/.test(await p.innerText('.dy')), 'the month'); assert.equal(await p.locator('.dy-day').count(), 30); assert.equal(await p.locator('.dy-day.on').count(), 2); assert.match(await p.innerText('.sheet'), /1 movie without a date/);
  await p.click('.dy-day:has-text("+1")'); await p.waitForSelector('.sheet .hit:has-text("Up")'); assert.equal(await p.locator('.sheet .hit').count(), 2); await p.locator('.sheet [aria-label=Close]').last().click(); await until(async () => await p.locator('.sheet').count() === 1, 'the day closed');
  await p.click('.dy-day[aria-label*=Heat]'); await p.waitForSelector('.detail');
  await p.done();
});
test('the battle makes a top 10 that stays, with Undo', async () => {
  const names = ['Heat', 'Up', 'Her', 'Jaws', 'Dune'], p = await open({ saved: names.map((n, i) => old(n, i + 1, { watchedAt: 1e12 + i })) });
  await p.click('[data-tab=seen]'); await p.click('#battleBtn'); await p.waitForSelector('.bt-card');
  const on = () => p.locator('.bt-top .steps .on').count(), pick = async () => { const n = await p.$$eval('.bt-card > b', x => x.map(b => b.textContent)); await p.locator('.bt-card').nth(names.indexOf(n[0]) < names.indexOf(n[1]) ? 0 : 1).click(); };
  await pick(); await until(async () => await on() === 1, 'one fight'); await p.click('.sheet .text-btn:has-text("Undo")'); await until(async () => await on() === 0, 'taken back');
  for (let i = 0; i < 10; i++) { await until(async () => await p.locator('.bt-first').count() || await on() === i, 'fight ' + i); await pick(); }
  await p.waitForSelector('.bt-first'); assert.match(await p.innerText('.bt-first'), /Heat/); assert.equal(await p.locator('.sheet .hit').count(), 4);
  await p.reload(); await p.click('[data-tab=seen]'); await p.waitForSelector('#battleBtn:has-text("Number 1: Heat")'); await p.click('#battleBtn'); await p.click('.sheet .text-btn:has-text("Start over")'); await p.waitForSelector('.bt-card'); await p.click('#undo'); await p.waitForSelector('.bt-first:has-text("Heat")');
  await p.done();
});
test('coming soon waits in its own row with a countdown', async () => {
  const p = await open({ saved: [old('Heat', 1), old('Shrek 5', 2)] });
  await p.waitForSelector('#soonBox:visible'); assert.match(await p.innerText('#soonBox'), /Coming soon[\s\S]*Shrek 5[\s\S]*In \d+ days/);
  assert.equal(await p.innerText('#heroTitle'), 'Heat'); assert.equal(await p.locator('#heroPick:visible').count(), 0);
  await p.click('#soon .tile'); await p.waitForSelector('.days'); assert.match(await p.innerText('.detail'), /Jun 30, 2099/);
  await p.done();
});
test('what is up next can be changed, for movies and series', async () => {
  const p = await open({ saved: [old('Heat', 1), old('Up', 2), old('Her', 3)] });
  assert.equal(await p.innerText('#heroTitle'), 'Her'); await p.click('#heroSwap'); assert.match(await p.innerText('.sheet .hit >> nth=0'), /Her\s+Up next now/);
  await p.click('.sheet .hit:has-text("Heat") .tile'); await until(async () => await p.innerText('#heroTitle') === 'Heat', 'Heat is up next'); await p.waitForSelector('.sheet', { state: 'detached' });
  await p.click('[data-tab=series]'); await p.click('#showAdd'); await p.keyboard.type('s');
  await p.click('.find .hit:has-text("Severance") .quick'); await p.click('.find-top .text-btn'); await p.waitForSelector('.set.hero:has-text("Severance")'); assert.equal(await p.locator('.set.hero .swap:visible').count(), 0);
  await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('popcorn-series', 1); q.onsuccess = () => { const t = q.result.transaction('series', 'readwrite'), s = t.objectStore('series'), g = s.get('tt3000001'); g.onsuccess = () => s.put({ ...g.result, id: 'tt3000009', title: 'Second', added: Date.now() + 1000 }); t.oncomplete = () => { q.result.close(); ok(); }; }; }));
  await p.reload(); await p.waitForSelector('#search:enabled'); await p.click('[data-tab=series]'); await p.waitForSelector('.set.hero:has-text("Second")');
  await p.waitForTimeout(1100); await p.click('.set.hero .swap'); await p.click('.sheet .hit:has-text("Severance") .tile'); await p.waitForSelector('.set.hero:has-text("Severance")');
  await p.done();
});
test('the spin stops with its pick in the middle, and never on the same film twice in a row', async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block' });
  const p = await open({ ctx, saved: [old('Heat', 1, { added: Date.now() }), old('Up', 2, { added: Date.now() }), old('A film with a name that is very long indeed, longer than its poster', 3, { added: Date.now() })] });
  await until(async () => (await p.db()).every(m => m.info || m.tried), 'details'); await p.click('#heroPick');
  const won = async () => { await p.waitForSelector('.won b'); await p.waitForTimeout(500); return p.evaluate(() => { const s = document.querySelector('.spin').getBoundingClientRect(), n = document.querySelectorAll('.spin-row .pic')[13], b = n.getBoundingClientRect(); return { title: document.querySelector('.won b').textContent, same: n.textContent, off: Math.abs(b.left + b.width / 2 - s.left - s.width / 2), shape: b.width / b.height }; }); };
  let last = '';
  for (let i = 0; i < 3; i++) { const w = await won(); assert.equal(w.title, w.same); assert.notEqual(w.title, last); assert.ok(w.off < 3, 'centred: ' + w.off); assert.ok(Math.abs(w.shape - 2 / 3) < .02, 'shape ' + w.shape); last = w.title; await p.click('.acts .btn:has-text("Spin again")'); await p.waitForTimeout(i ? 50 : 300); }
  await won(); await p.click('.acts .btn:has-text("See it")'); await p.waitForSelector('.detail');
  await p.done();
});
test('the spin never picks a film that is not out', async () => {
  const y = String(new Date().getFullYear()), film = (title, n, more) => old(title, n, { added: Date.now(), extra: { imdb: 'tt900000' + n }, info: { id: 'tt900000' + n, name: title, year: y, out: '', genres: ['Drama'], cast: [], director: [], mins: 0, rating: 0, poster: null, ...more }, checked: Date.now() });
  const p = await open({ saved: [film('This Year', 1), film('Dated', 2, { out: '2099-01-01', year: '2099' }), film('Old Guess', 3, { year: String(y - 8) }), film('Seen By People', 4, { rating: 7 }), film('Classic', 5, { year: '1995', rating: 8, mins: 100 })] });
  assert.equal(await p.locator('#soon .card').count(), 3); await p.click('#heroPick');
  for (let i = 0; i < 4; i++) { const all = await p.$$eval('.spin-row .pic', n => n.map(x => x.textContent)); assert.ok(all.length && all.every(t => !/This Year|Dated|Old Guess/.test(t)), all.join()); await p.click('.sheet .chip >> nth=0'); await p.waitForTimeout(80); }
  await p.done();
});
test('films in theaters have their own row on My List', async () => {
  const ago = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), film = (title, n, out) => old(title, n, { added: Date.now(), extra: { imdb: 'tt900000' + n }, info: { id: 'tt900000' + n, name: title, year: out.slice(0, 4), out, genres: ['Drama'], cast: [], director: [], mins: 100, rating: 7, poster: null }, checked: Date.now() });
  const p = await open({ saved: [old('Heat', 1, { added: Date.now() + 9e5 }), film('New One', 2, ago(10)), film('Newest', 3, ago(2)), film('Gone', 4, ago(60)), { ...film('Seen', 5, ago(5)), watchedAt: Date.now() }] });
  await p.waitForSelector('#cinemaBox:visible'); assert.deepEqual(await p.$$eval('#cinema .cap', n => n.map(x => x.textContent)), ['Newest', 'New One']); assert.match(await p.innerText('#cinemaBox'), /In theaters[\s\S]*Since /);
  const list = await p.innerText('#todo'); assert.match(list + await p.innerText('#heroTitle'), /Gone/); assert.doesNotMatch(list, /New One|Newest/);
  await p.click('#cinema .tile'); await p.waitForSelector('.detail'); await p.done();
});
test('In theaters shows on My List with nothing saved, and lists kept by an older version are fetched again', async () => {
  const was = SOON.released; SOON.released = new Date(Date.now() - 5 * 864e5).toISOString();
  try {
    const ctx = await browser.newContext({ ...devices['iPhone 15'], serviceWorkers: 'block', reducedMotion: 'reduce' }), first = await ctx.newPage(); await first.goto(url + 'popcorn-192.png');
    await first.evaluate(async () => { const c = await caches.open('my-movies-data'); for (const p of ['top', 'year/genre=' + new Date().getFullYear(), 'year/genre=' + (new Date().getFullYear() - 1)]) await c.put('https://v3-cinemeta.strem.io/catalog/movie/' + p + '.json', new Response(JSON.stringify({ at: Date.now(), data: [{ id: 'tt2000001', name: 'Shrek 5', year: '2026', genres: [], cast: [], director: [], rating: 0, poster: null }] }))); });
    const p = await open({ ctx, saved: [old('Heat', 1)] });
    await p.waitForSelector('#theaterIdeas:visible .card'); assert.match(await p.innerText('#cinemaBox'), /In theaters[\s\S]*Shrek 5\s+Since /);
    await p.click('#theaterIdeas .quick'); await p.waitForSelector('#cinema:visible .tile'); assert.equal(await p.locator('#theaterIdeas:visible').count(), 0);
    await p.done();
  } finally { SOON.released = was; }
});
test('Discover has the films in theaters, for movies only', async () => {
  const was = SOON.released; SOON.released = new Date(Date.now() - 5 * 864e5).toISOString();
  try {
    const p = await open({ saved: [old('Heat', 1)] }), row = s => p.locator(s + ' .shelf:has(h2:text-is("In theaters"))');
    await p.click('[data-tab=discover]'); await row('#filmRows').waitFor(); assert.match(await row('#filmRows').innerText(), /Shrek 5\s+Since /); assert.equal(await row('#filmRows').locator('.card').count(), 1);
    await p.click('[data-tab=series]'); await p.click('#showBrowse'); await p.waitForSelector('#showRows h2:has-text("Popular now")'); assert.equal(await row('#showRows').count(), 0);
    await p.done();
  } finally { SOON.released = was; }
});
test('an awaited film that is out is told once, on opening', async () => {
  const film = (id, title, out, n) => old(title, n, { added: Date.UTC(2026, 0, 1), extra: { imdb: id }, info: { id, name: title, year: out.slice(0, 4), out, genres: [], cast: [], director: [], mins: 100, rating: 0, poster: null }, checked: Date.now() });
  const was = SOON.released; SOON.released = '2026-12-30T00:00:00.000Z';
  const p = await open({ saved: [film('tt2000001', 'Shrek 5', '2026-12-30', 2), old('Heat', 1)] });
  await p.waitForSelector('.sheet:has-text("It’s out now")'); assert.match(await p.innerText('.sheet'), /Shrek 5[\s\S]*Dec 30, 2026/); assert.doesNotMatch(await p.innerText('.sheet'), /Heat/);
  await p.click('.sheet .btn:has-text("Watch next")'); await until(async () => await p.innerText('#heroTitle') === 'Shrek 5', 'up next');
  await p.reload(); await p.waitForSelector('#search:enabled'); await p.waitForTimeout(500); assert.equal(await p.locator('.sheet').count(), 0);
  SOON.released = was;
  const q = await open({ saved: [film('tt2000001', 'Shrek 5', '2026-12-30', 2)] });   // the saved day has passed, but the film was moved
  await q.waitForSelector('#soonBox:visible'); assert.equal(await q.locator('.sheet').count(), 0);
  await p.done(); await q.done();
});
test('series: add, tick episodes, catch up, back up', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  await p.click('[data-tab=series]'); await p.click('#showAdd'); await p.keyboard.type('sev'); await p.waitForSelector('.find .hit:has-text("Severance")'); await p.click('.find .hit .quick'); await p.click('.find-top .text-btn');
  await p.waitForSelector('.show:has-text("S1 E1 · Good News")'); await p.click('.big-art .btn:has-text("Watched S1 E1")'); await p.waitForSelector('.show:has-text("S1 E2 · Half Loop")');
  await p.click('.show .tile'); await p.click('.sheet .chip:has-text("Season 2")'); await p.click('.ep:has-text("Hello")'); await p.click('#undo:has-text("Yes")');
  await p.waitForSelector('.sheet:has-text("3 of 3")'); assert.equal(await p.locator('.ep:has-text("Later")').isDisabled(), true); assert.equal(await p.locator('.ep:has-text("Special")').count(), 0);
  await p.keyboard.press('Escape'); await p.waitForSelector('#shows:has-text("New episodes coming")'); assert.match(await p.innerText('#showTotal'), /3 episodes watched, 3 hours/);
  await p.click('[data-tab=list]'); assert.equal((await p.db()).length, 1, 'series never mix with movies');
  await p.click('#settings'); const got = p.waitForEvent('download'); await p.click('.line:has-text("Save a backup")'); const file = await (await got).path(); await p.keyboard.press('Escape');
  await p.click('[data-tab=series]'); await p.click('.show .tile'); await p.click('.sheet .danger'); await p.waitForSelector('#noShows:visible');
  await p.click('[data-tab=list]'); await p.click('#settings'); const ask = p.waitForEvent('filechooser'); await p.click('.line:has-text("Bring back")'); await (await ask).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: fs.readFileSync(file) });
  await p.click('[data-tab=series]'); await p.waitForSelector('#shows:has-text("New episodes coming")');
  await p.done();
});
test('series have their own Discover', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  await p.click('[data-tab=series]'); assert.equal(await p.locator('#seriesFind:visible').count(), 0);
  await p.click('#showBrowse'); await p.waitForSelector('#showRows h2:has-text("New series")'); assert.match(await p.innerText('#showRows'), /Popular now[\s\S]*Loved by everyone/);
  await p.click('#showGenres .chip:has-text("Crime")'); await p.waitForSelector('#showGrid .card'); assert.equal(await p.locator('#showGrid .card').count(), 1);
  await p.click('#showGrid .quick'); await p.waitForSelector('#showGrid .quick.in'); await p.click('#showGenres .chip:has-text("Crime")'); await p.waitForSelector('#showRows:visible');
  await p.click('#halves button:has-text("My series")'); await p.waitForSelector('.show:has-text("Sherlock")'); await p.click('#search'); await p.click('.find .hit:has-text("Severance") .quick'); await p.click('.find-top .text-btn');
  await p.waitForSelector('.set.watch .show'); await p.click('.set.watch .show:has-text("Severance") .quick, .set.hero .show:has-text("Severance") .btn'); await p.waitForSelector('.set.hero:has-text("Severance")');
  await p.click('#halves button:has-text("Discover")'); await p.click('[data-tab=list]'); await p.click('[data-tab=series]'); assert.equal(await p.locator('#seriesFind:visible').count(), 1);
  await p.click('[data-tab=discover]'); await p.waitForSelector('#filmRows h2:has-text("New movies")'); assert.equal((await p.db()).length, 1);
  await p.done();
});
test('Discover shows what is coming soon, and refreshes it once a day', async () => {
  const p = await open({ saved: [old('Heat', 1)] }), names = sel => p.$$eval(sel + ' .coming .cap', n => n.map(x => x.textContent));
  await p.click('[data-tab=discover]'); await until(async () => (await names('#filmRows')).join() === 'Comet,Shrek 5', 'the new film, in order, and no film that is out');
  assert.match(await p.innerText('#filmRows .coming'), /30 Jun 2099|Jun 30, 2099/);
  assert.match(await p.innerText('#filmRows .coming .card:has-text("Comet")'), /(5 Jan|Jan 5,) 2099, Egypt/);
  await p.click('#filmRows .coming .card:has-text("Comet") .quick'); await until(async () => (await p.db()).some(m => m.title === 'Comet'), 'added');
  await p.click('[data-tab=series]'); await p.click('#showBrowse'); await until(async () => (await names('#showRows')).join() === 'The Pitt', 'the next season'); assert.match(await p.innerText('#showRows .coming'), /Season 2\s+(9 Mar|Mar 9), 1:00\sAM/);
  const asked = () => p.asked.filter(a => a === 'wikidata').length; assert.equal(asked(), 1);
  await p.reload(); await p.waitForSelector('#search:enabled'); await p.click('[data-tab=discover]'); await p.waitForSelector('#filmRows .coming .card'); await p.waitForTimeout(300); assert.equal(asked(), 1);
  await p.evaluate(async () => { const c = await caches.open('my-movies-data'), k = 'https://popcorn.local/coming-movie', d = await (await c.match(k)).json(); await c.put(k, new Response(JSON.stringify({ ...d, at: d.at - 25 * 36e5 }))); });
  p.noWiki = true; await p.reload(); await p.waitForSelector('#search:enabled'); await p.click('[data-tab=discover]'); await until(() => asked() === 2, 'asked again after a day'); await p.waitForTimeout(300);
  assert.equal((await names('#filmRows')).join(), 'Comet,Shrek 5');
  await p.done();
});
test('the next part of a film comes first in More like this', async () => {
  const p = await open({ saved: [old('Jaws', 1)] }), first = async name => { await p.click(`#filmRows .card:has(.cap:text-is("${name}")) .tile >> nth=0`); await p.waitForSelector('.info .sub:has-text("Next part")'); const all = await p.$$eval('.info .reel .cap', n => n.map(x => x.textContent)); await p.click('.info .close, [aria-label="Close"]'); await p.waitForSelector('.info', { state: 'detached' }); return all; };
  await p.click('[data-tab=discover]'); await p.waitForSelector('#filmRows h2:has-text("Popular now")');
  assert.equal((await first('Dune'))[0], 'Dune: Part Two');
  p.noWiki = true; const heat = await first('Heat'); assert.equal(heat[0], 'Heat: The Return'); assert.ok(!heat.includes('Heat 3'));
  await p.done();
});
test('a name on the movie page opens everything that person made', async () => {
  const p = await open({ saved: [old('Heat', 1, { watchedAt: Date.now() })] });
  await p.click('[data-tab=seen]'); await p.click('#seen .tile:has-text("Heat")'); await p.click('.name-link:has-text("One Actor")');
  const text = async () => (await p.innerText('.sheet')).replace(/\s+/g, ' ');
  await p.waitForSelector('.sheet .who:has-text("You watched 1 of 3")');
  assert.match(await text(), /Watched Heat.*Not watched yet Insomnia.*Serpico.*Not out yet Heat 9/); assert.doesNotMatch(await text(), /Some Series/);
  await p.click('.sheet .btn:has-text("Add the other 2 to My List")'); await until(async () => (await p.db()).filter(m => !m.deleted).length === 3, 'both added'); assert.equal(await p.locator('.sheet .btn.wide').count(), 0);
  await p.click('#undo'); await until(async () => (await p.db()).filter(m => !m.deleted).length === 1, 'both taken back'); await p.waitForSelector('.sheet .btn:has-text("Add the other 2")');
  await p.click('.sheet [aria-label=Close]'); await p.waitForSelector('.sheet', { state: 'detached' });
  p.noWiki = true; await p.click('.name-link:has-text("Dir")'); await p.waitForSelector('.sheet .note:has-text("Can’t reach")');
  p.noWiki = false; await p.click('.sheet .note .btn'); await p.waitForSelector('.sheet .who:has-text("You watched 1 of 3")');
  await p.done();
});
test('a collection shows how much of it is watched, and adds the rest', async () => {
  const p = await open({ saved: [old('Dune', 1, { watchedAt: Date.now() }), old('Up', 2, { watchedAt: Date.now() })] });
  await p.click('[data-tab=seen]'); await p.waitForSelector('#sets .saga:has-text("1 of 2 watched")'); assert.equal(await p.locator('#sets .saga').count(), 1);
  await p.click('#sets .saga'); assert.match((await p.innerText('.sheet')).replace(/\s+/g, ' '), /^Dune .*1 of 2 watched .*missing one.*Watched .*Dune: Part Two/);
  await p.click('.sheet .hit .tile:has-text("Part Two")'); await p.waitForSelector('.detail .story:has-text("Dune collection"):has-text("1 of 2 watched")');
  await p.click('.acts .btn:has-text("Watched")'); await p.click('.sheet .line:has-text("Today")'); await p.waitForSelector('.detail .story:has-text("All 2 watched")');
  await p.click('.detail [aria-label=Close]'); await p.waitForSelector('.sheet:has-text("You watched them all")');
  assert.equal(p.asked.filter(a => a === 'groups').length, 2);
  await p.done();
});
test('a season or the whole series is marked watched at once', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  await p.click('[data-tab=series]'); await p.click('#showAdd'); await p.keyboard.type('sev'); await p.click('.find .hit:has-text("Severance") .tile');
  assert.equal(await p.getAttribute('.sheet .circ a', 'href'), 'https://www.justwatch.com/eg/search?q=Severance');
  await p.click('.marks .btn:has-text("Mark whole series")'); await p.waitForSelector('.marks .btn.on:has-text("All watched")'); await p.waitForSelector('.sheet:has-text("3 of 3")');
  await p.click('#undo'); await p.waitForSelector('.sheet .btn:has-text("Add to my series")');
  await p.click('.sheet .chip:has-text("Season 1")'); await p.click('.marks .btn:has-text("Mark season 1")'); await p.waitForSelector('.sheet:has-text("2 of 3")');
  await p.click('.marks .btn.on:has-text("Season 1")'); await p.waitForSelector('.sheet:has-text("0 of 3")');
  await p.done();
});
test('without internet the list opens and movies can still be added', async () => {
  const p = await open({ saved: [old('Heat', 1)], online: false });
  assert.equal(await p.innerText('#heroTitle'), 'Heat');
  await p.click('[data-tab=discover]'); await p.waitForSelector('.note'); await p.click('#search'); await p.keyboard.type('Jaws'); await p.click('.hit .tile:has-text("myself")'); await p.click('.sheet .btn.wide');
  await until(async () => (await p.db()).length === 2, 'added offline');
  await p.done();
});
test('two devices share stars and removals; an older server loses nothing here', async () => {
  const sync = service(), a = await open({ saved: [old('Heat', 1, { extra: { rating: 4, imdb: 'tt1000001' } })], sync }), b = await open({ sync });
  await a.click('#settings'); await a.click('.line:has-text("Sync")'); await a.click('.btn:has-text("Start syncing")');
  const code = await a.innerText('.code');
  await b.click('#settings'); await b.click('.line:has-text("Sync")'); await b.fill('.sheet form input', code.toLowerCase()); await b.click('.btn:has-text("Use this code")');
  await until(async () => (await b.db()).find(m => m.title === 'Heat')?.extra.rating === 4, 'stars on the second device');
  await b.keyboard.press('Escape'); await b.keyboard.press('Escape');
  await b.click('#heroDone'); await b.click('.sheet .line:has-text("Today")');
  await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await until(async () => { await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); return (await a.db()).find(m => m.title === 'Heat')?.watchedAt; }, 'watched on the first device');
  await a.done(); await b.done();
});
test('backup goes out and comes back', async () => {
  const p = await open({ saved: [old('Heat', 1, { extra: { note: 'hi' } })] });
  const file = await p.evaluate(() => JSON.stringify({ app: 'my-movies', battle: { score: { x1: [1100, 2] }, met: [] }, movies: [{ id: 'x1', title: 'Jaws', added: 5, watchedAt: 9, photo: null, extra: { rating: 5 } }, { id: 'old-1', title: 'Heat', added: 1 }] }));
  await p.click('#settings'); const ask = p.waitForEvent('filechooser'); await p.click('.line:has-text("Bring back")'); await (await ask).setFiles( { name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await until(async () => (await p.db()).some(m => m.title === 'Jaws' && m.extra.rating === 5), 'brought back');
  const heat = (await p.db()).filter(m => m.title === 'Heat'); assert.equal(heat.length, 1); assert.equal(heat[0].extra.note, 'hi');
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('my-movies.prefs')).battle.score), { x1: [1100, 2] });
  await p.done();
});
test('a newly added icon starts from a backup', async () => {
  const p = await open();
  const ask = p.waitForEvent('filechooser'); await p.click('#emptyRestore');
  await (await ask).setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'my-movies', movies: [{ id: 'x1', title: 'Jaws', added: 5 }] })) });
  await p.waitForSelector('#hero:visible'); assert.equal(await p.innerText('#heroTitle'), 'Jaws');
  await p.done();
});
test('a theme is chosen in Settings and stays', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  await p.click('#settings'); await p.click('.line:has-text("Theme")'); await p.click('[data-pick=ocean]');
  assert.equal(await p.getAttribute('[data-pick=ocean]', 'aria-pressed'), 'true');
  await p.keyboard.press('Escape'); assert.match(await p.innerText('.line:has-text("Theme")'), /Ocean/);
  await p.reload(); await p.waitForSelector('#search:enabled');
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(5, 22, 38)');
  await p.done();
});
test('Watched asks when; without a day it is still watched, and the day can be added later', async () => {
  const p = await open({ saved: [old('Heat', 1), old('Up', 2), old('Her', 3)] }), at = async t => (await p.db()).find(m => m.title === t).watchedAt, seen = async t => new Date(await at(t)).toDateString();
  await until(async () => (await p.db()).every(m => m.info), 'details, which the hours below need');
  await p.click('#heroDone'); await p.click('.sheet [aria-label=Close]');
  await until(async () => await at('Her') === 1, 'watched without a day');
  await p.click('#undo'); await until(async () => await at('Her') === null, 'undone');
  await p.click('#heroDone'); await p.click('.sheet .btn:has-text("Skip the date")'); await until(async () => await at('Her') === 1, 'skipped');
  await p.click('[data-tab=seen]'); assert.match(await p.textContent('#seen'), /No date\s*1 movie\s*Her/); assert.match(await p.innerText('#statsCard'), /1 movie, \d+ hours/); await p.click('[data-tab=list]');
  await p.click('#heroDone'); await p.click('.sheet .line:has-text("Yesterday")');
  await until(async () => await seen('Up') === new Date(Date.now() - 864e5).toDateString(), 'yesterday');
  await p.click('#heroDone'); await p.fill('.sheet input[type=date]', '2026-06-15'); assert.equal(await at('Heat'), null); await p.click('.sheet .btn:has-text("Save")');
  await until(async () => await seen('Heat') === 'Mon Jun 15 2026', 'another day');
  await p.click('[data-tab=seen]'); await p.click('#seen .tile:has-text("Her")'); assert.match(await p.innerText('.detail .line'), /Add the date/); await p.fill('.detail input[type=date]', '2026-06-16');
  await until(async () => await seen('Her') === 'Tue Jun 16 2026', 'day added later'); await p.keyboard.press('Escape');
  await p.click('[data-tab=discover]'); await p.click('.shelf:not(:first-child) .tile:has-text("Jaws") >> nth=0'); await p.click('.acts .btn:has-text("Watched")'); await p.click('.sheet .line:has-text("Today")');
  await until(async () => (await p.db()).some(m => m.title === 'Jaws' && m.watchedAt > 1e12), 'added as watched');
  await p.done();
});
test('Check for updates says when all is well, and brings a new version in by itself', async () => {
  let version = 1, broken = false;
  const s = http.createServer((q, r) => { const name = q.url.split('?')[0]; if (broken && name === '/sw.js') { r.writeHead(500); return r.end(); } const f = path.join(root, name.replace(/\/$/, '/index.html')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': types[path.extname(f)] || 'text/plain' }); r.end(name === '/sw.js' ? String(d).replace(/my-movies-v\d+/, 'my-movies-v' + version) : d); }); });
  await new Promise(go => s.listen(0, go));
  const ctx = await browser.newContext({ ...devices['iPhone 15'], reducedMotion: 'reduce' }), p = await ctx.newPage(), at = `http://localhost:${s.address().port}/`;
  p.setDefaultTimeout(8000);
  await p.goto(at); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.waitForSelector('#search:enabled');
  const line = p.locator('.sheet .line:has-text("Check for updates")');
  await p.click('#settings'); await line.click(); await p.waitForSelector('.sheet .line:has-text("Up to date")');
  broken = true; await line.click(); await p.waitForSelector('.sheet .line:has-text("Try again")'); broken = false;
  version = 2; await line.click();
  await p.waitForSelector('#toast.show:has-text("Popcorn just updated")');
  await p.click('#settings'); await p.waitForSelector('.sheet :text("Version 2.")');
  await ctx.close(); s.close();
});
test('search covers the whole screen, also where an iPhone makes the page shorter than the screen', async () => {
  const p = await open({ saved: [old('Heat', 1)] });
  const seen = () => p.evaluate(() => getComputedStyle(document.getElementById('app')).opacity);
  await p.click('#search'); assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.find')).position), 'fixed');
  await until(async () => await seen() === '0', 'the page under search is hidden');
  await p.click('.find .text-btn'); assert.equal(await seen(), '1');
  await p.click('#settings'); await p.waitForTimeout(100); assert.equal(await seen(), '1');
  await p.keyboard.press('Escape'); await p.done();
});
test('with movement on: long pages fill in by themselves, and everything is back after closing', async () => {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], timezoneId: 'Africa/Cairo', serviceWorkers: 'block' }), now = Date.now();
  const p = await open({ ctx, saved: Array.from({ length: 12 }, (_, i) => old('Film ' + i, i, { watchedAt: now - i * 31 * 864e5 })) });
  await p.click('[data-tab=seen]'); await p.click('#diaryBtn'); await p.waitForSelector('.dy-day.on');
  const full = () => p.locator('.dy-day.on').count();
  await until(async () => await full() === 12, 'every month is filled');
  await p.keyboard.press('Escape'); await p.waitForSelector('.sheet', { state: 'detached' });
  await p.click('[data-tab=list]'); await p.click('#search'); await p.waitForTimeout(400); await p.keyboard.type('heat'); await p.waitForSelector('.hit b:text-is("Heat")');
  await p.click('.hit .tile'); await p.waitForSelector('.detail .facts'); await p.waitForTimeout(700);
  assert.deepEqual(await p.evaluate(() => [document.getElementById('app').style.opacity, document.querySelector('.find').style.opacity]), ['0', '0']);
  await p.keyboard.press('Escape'); await p.waitForSelector('.detail', { state: 'detached' }); assert.equal(await p.evaluate(() => document.querySelector('.find').style.opacity), '');
  await p.keyboard.press('Escape'); await p.waitForSelector('.find', { state: 'detached' });
  assert.deepEqual(await p.evaluate(() => { const a = document.getElementById('app'); return [a.style.opacity, a.hasAttribute('aria-hidden')]; }), ['', false]);
  await p.click('[data-tab=seen]'); await p.click('#statsCard'); await p.waitForSelector('.sheet'); await p.done();
});

test('missing posters come from inside the app, and the photo search never runs by itself', async () => {
  const p = await open({ saved: [old('صاحب الجلالة', 1, { added: 5 }), old('Nobody knows this one', 2, { added: 4 })] });
  const photo = []; p.on('request', r => { if (r.url().includes('/photo')) photo.push(r.url()); });
  await p.waitForFunction(() => document.querySelector('.pic img.on[src^="posters/tt"]'));
  await p.waitForTimeout(400);
  const saved = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('my-movies', 1); q.onsuccess = () => { const g = q.result.transaction('movies').objectStore('movies').getAll(); g.onsuccess = () => ok(g.result); }; }));
  assert.match(saved.find(m => m.title === 'صاحب الجلالة').extra.imdb, /^tt\d+$/);
  assert.equal(saved.find(m => m.title === 'Nobody knows this one').photo ?? null, null);
  assert.deepEqual(photo, []);
  // An Arabic name finds the movie, with its poster.
  await p.click('#search'); await p.fill('.find input', 'اجازه نص السنه');
  await p.waitForSelector('.find .hit[data-film] .pic img.on[src^="posters/tt"]');
  assert.match(await p.textContent('.find .hit[data-film] b'), /نص السنة/);
  assert.deepEqual(p.errors, []);
});
test('movie night: only movies that fit the time, and when it would end', async () => {
  const p = await open({ saved: [old('Heat', 1), old('Inception', 2), old('Dune', 3)] });
  await until(async () => (await p.db()).every(m => m.info), 'details');
  const mins = Object.fromEntries((await p.db()).map(m => [m.title, m.info.mins]));
  await p.click('#heroPick'); await p.waitForSelector('.won .ends'); assert.match(await p.innerText('.won .ends'), /ends at \d/);
  for (const [name, most] of [['1½ h', 90], ['2 h', 120], ['2½ h', 150]]) {
    await p.click(`.sheet .chip:text-is("${name}")`); const any = Object.values(mins).some(n => n <= most);
    await p.waitForSelector(any ? '.won b' : '.spin .soft'); if (any) assert.ok(mins[await p.innerText('.won b')] <= most);
  }
  await p.done();
});
test('the Egyptian section: a row in Discover, its own page with stars, and series found in Arabic', async () => {
  const p = await open();
  await p.click('[data-tab=discover]'); await p.waitForSelector('#filmRows .shelf h2:has-text("Egyptian movies")');
  await p.click('#filmRows [aria-label="See all: Egyptian movies"]'); await p.waitForSelector('#filmEgypt .shelf h2:has-text("Mona Zaki")');
  assert.equal(await p.locator('#filmRows:visible, #filmGrid:visible').count(), 0); assert.ok(await p.locator('#filmEgypt .card').count() > 300);
  await p.click('#filmEgypt .card .quick >> nth=0'); await until(async () => (await p.db()).length === 1, 'added');
  await p.click('#filmEgypt [aria-label="See all: Adel Imam"]'); await p.waitForSelector('.sheet h2:has-text("Adel Emam")'); await p.keyboard.press('Escape'); await p.waitForSelector('.sheet', { state: 'detached' });
  await p.click('#filmGenres .chip:has-text("Horror")'); await p.waitForSelector('#filmGrid .card'); assert.ok(!await p.isVisible('#filmEgypt'));
  await p.click('#filmGenres .chip:has-text("Horror")'); assert.ok(await p.isVisible('#filmRows'));
  await p.click('[data-tab=series]'); await p.click('#search'); await p.fill('.find input', 'جراند اوتيل'); await p.waitForSelector('.find .hit[data-show]'); assert.match(await p.innerText('.find .hit b'), /جراند/);
  await p.done();
});
