import test from 'node:test';
import assert from 'node:assert/strict';
import { norm, minutes, length, trim, match, arrange, stats, suggest, fits, readBackup, cleanExtra, views, withViews, pace, wait, trimShow, progress, readShows, part, stem, ownSeries, inOrder, diary, nextPair, fight, ranking, readBattle, storyPages, lookBack, works, setName, byDay, poster, findArabic } from '../logic.js';

const film = (name, more) => ({ id: 'tt1', name, year: '2000', genres: [], rating: 7, mins: 100, director: [], ...more });
test('titles and lengths', () => {
  assert.equal(norm('Amélie & the Café!'), 'amelie and the cafe');
  assert.equal(norm('الفيل الأزرق'), norm('الفيل  الأزرق'));
  assert.deepEqual(['148 min', '2h 28min', '', null, '90'].map(minutes), [148, 148, 0, 0, 90]);
  assert.deepEqual([148, 120, 45, 0].map(length), ['2h 28m', '2h', '45m', '']);
});
test('only a sure match is used', () => {
  const found = [film('Dune', { id: 'tt2', year: '2021' }), film('Dune', { id: 'tt3', year: '1984' }), film('Dune Drifter')];
  assert.equal(match('dune', found).id, 'tt2');
  assert.equal(match('Dune (1984)', found).id, 'tt3');
  assert.equal(match('Dun', found), null);
  assert.equal(match('2012', [film('2012', { id: 'tt9' })]).id, 'tt9');
});
test('data from the web is checked', () => {
  assert.equal(trim({ id: 'x', name: 'a' }), null);
  const f = trim({ id: 'tt5', name: 'A', poster: 'javascript:alert(1)', background: 'https://a/"x', trailerStreams: [{ ytId: '"><script>' }], runtime: '90 min', genres: 'Drama, War', imdbRating: 'N/A' });
  assert.deepEqual([f.poster, f.back, f.trailer, f.mins, f.genres, f.rating], [null, null, null, 90, ['Drama', 'War'], 0]);
});
test('sorting and filters', () => {
  const list = [{ title: 'B', added: 1, info: film('B', { mins: 90, genres: ['Comedy'] }) }, { title: 'A', added: 2, info: film('A', { mins: 180, rating: 9 }) }, { title: 'C', added: 3 }];
  const names = o => arrange(list, o).map(m => m.title).join('');
  assert.deepEqual([names({}), names({ sort: 'az' }), names({ sort: 'short' }), names({ sort: 'best' }), names({ short: true }), names({ genre: 'Comedy' })], ['CAB', 'ABC', 'BAC', 'ABC', 'B', 'B']);
  list[0].extra = { pin: 99 };
  assert.equal(names({}), 'BCA');
  assert.equal(fits(list, 'funny').length, 1);
  assert.deepEqual(fits([{ info: { mins: 90, genres: [] } }, { info: { mins: 121, genres: [] } }, {}], 'any', 120).length, 1);
});
test('the year in numbers', () => {
  const at = (y, m) => new Date(y, m, 5).getTime();
  const s = stats([{ title: 'A', watchedAt: at(2026, 0), extra: { rating: 4 }, info: film('A', { genres: ['Drama'] }) }, { title: 'B', watchedAt: at(2026, 11), extra: { rating: 5 } }, { title: 'C', watchedAt: at(2025, 1) }, { title: 'D', watchedAt: null }], 2026);
  assert.deepEqual([s.total, s.hours, s.average, s.months[0], s.months[11], s.best.title], [2, 2, 4.5, 1, 1, 'B']);
  const list = [{ title: 'A', watchedAt: at(2026, 0), info: film('A', { mins: 120 }) }, { title: 'N', watchedAt: 1, info: film('N', { mins: 180 }) }, { title: 'D', watchedAt: null, info: film('D') }];
  assert.deepEqual([stats(list).total, stats(list).hours, stats(list, 2026).hours, stats(list, 1970).total], [2, 5, 2, 0]);
});
test('suggestions follow taste and skip what is already here', () => {
  const mine = [{ title: 'X', extra: { imdb: 'tt10', rating: 5 }, info: film('X', { genres: ['Horror'] }) }, { title: 'Y', extra: { rating: 1 }, info: film('Y', { genres: ['Romance'] }) }];
  const got = suggest(mine, [film('R', { id: 'tt11', genres: ['Romance'] }), film('X', { id: 'tt10' }), film('H', { id: 'tt12', genres: ['Horror'] }), film('H', { id: 'tt12', genres: ['Horror'] })]);
  assert.deepEqual(got.map(f => f.name), ['H', 'R']);
  assert.deepEqual(suggest([], [film('H')]), []);
});
test('backups come back clean, other files are refused', () => {
  const list = readBackup(JSON.stringify({ app: 'my-movies', movies: [{ id: 'a', title: 'A', added: 5, photo: 'https://x', extra: { rating: 9, note: 'n' } }, { id: '_sync', title: 'x', added: 1 }, { title: 'no id' }] }));
  assert.deepEqual(list, [{ id: 'a', title: 'A', added: 5, watchedAt: null, photo: null, extra: { note: 'n' } }]);
  assert.throws(() => readBackup('{}'));
  assert.deepEqual(cleanExtra(null), {});
});
test('every viewing counts, in its own year', () => {
  const at = (y, m) => new Date(y, m, 5).getTime(), A = { title: 'A', watchedAt: at(2027, 0), extra: { seen: [at(2026, 3), 1] }, info: film('A', { mins: 120 }) }, later = { title: 'B', watchedAt: null, extra: { seen: [at(2026, 3)] }, info: film('B', { mins: 60 }) };
  assert.deepEqual([stats([A, later]).total, stats([A, later]).hours, stats([A, later], 2026).total, stats([A, later], 2026).months[3], stats([A, later], 2027).hours], [4, 7, 2, 2, 2]);
  const older = withViews(A, [...views(A), at(2025, 1)]); assert.equal(older.watchedAt, at(2027, 0)); assert.equal(older.extra.seen.length, 3);
  assert.deepEqual(cleanExtra({ seen: ['x', -1, 5] }), { seen: [5] }); assert.deepEqual(cleanExtra({ seen: [] }), {});
});
test('the yearly goal knows the plan', () => {
  const mid = new Date(2027, 6, 2, 12);
  assert.deepEqual([pace(30, 50, mid), pace(20, 50, mid).ahead, pace(60, 50, mid).full, pace(3, 0, mid).full], [{ full: .6, ahead: 5 }, -5, 1, 0]);
});
test('films that are not out yet', () => {
  const now = new Date(2027, 0, 2, 23, 30);
  assert.deepEqual([wait({ out: '2027-01-03' }, now), wait({ out: '2027-01-02' }, now), wait({ out: '', year: '2028' }, now), wait({ year: '2027' }, now), wait({ year: '2027', rating: 7 }, now), wait({ year: '2018' }, now), wait({ year: '2018', mins: 90 }, now), wait({ year: '1970' }, now), wait({ year: '' }, now), wait({ year: '', mins: 90 }, now), wait(null, now)], [1, null, Infinity, Infinity, null, Infinity, null, null, Infinity, null, null]);
});
test('a series knows the next episode', () => {
  const v = (season, episode, released) => ({ season, episode, released, name: 'E' + episode }), info = trimShow({ id: 'tt5', name: 'S', status: 'Continuing', videos: [v(2, 1, '2030-01-01'), v(1, 2, '2020-01-02'), v(1, 1, '2020-01-01'), v(1, 1, '2020-01-01'), v(0, 1, '2019-01-01'), null] }), now = Date.UTC(2027, 0, 2);
  assert.equal(info.eps.length, 3);
  const at = done => { const p = progress({ info, done }, now); return [p.kind, p.next?.e, p.left, p.count, p.soon?.s]; };
  assert.deepEqual([at({}), at({ '1-1': 1 }), at({ '1-1': 1, '1-2': 1 })], [['watch', 1, 2, 0, 2], ['watch', 2, 1, 1, 2], ['wait', undefined, 0, 2, 2]]);
  assert.equal(progress({ info: { ...info, going: false, eps: info.eps.slice(0, 2) }, done: { '1-1': 1, '1-2': 1 } }, now).kind, 'done');
  assert.deepEqual(readShows('{}'), []);
  assert.deepEqual(readShows(JSON.stringify({ series: [{ id: 'tt5', title: 'S', added: 9, done: { '1-1': 5, bad: 1 } }, { id: 'x' }] })), [{ id: 'tt5', title: 'S', added: 9, poster: null, info: null, done: { '1-1': 5 } }]);
});

test('the other parts of a film', () => {
  assert.deepEqual(['Dune: Part Two', 'Iron Man 2', 'The Godfather Part II', 'Blade Runner 2049', '1917'].map(n => part(n)), [{ base: 'dune', n: 2 }, { base: 'iron man', n: 2 }, { base: 'the godfather', n: 2 }, { base: 'blade runner 2049', n: 1 }, { base: '1917', n: 1 }]);
  assert.deepEqual(['Avatar', 'Avatar: The Way of Water', 'Shrek 2', 'Dune: Part Two', 'Spider-Man: No Way Home', 'Up'].map(stem), ['avatar', 'avatar', 'shrek', 'dune', 'spider man', 'up']);
  const studio = Array.from({ length: 30 }, (_, i) => ['studio', 'x' + i]);
  assert.deepEqual(ownSeries([...studio, ['studio', 'a'], ['own', 'a'], ['own', 'b'], ['own', 'c']], 'a'), ['b', 'c']);
  assert.deepEqual(ownSeries([...studio, ['studio', 'a']], 'a'), []);
  const f = (id, out) => ({ id, out }), all = [f('1', '2001-01-01'), f('3', '2007-01-01'), f('4', '2010-01-01')];
  assert.deepEqual(inOrder(f('2', '2004-01-01'), all).map(x => x.id), ['3', '1', '4']);
  assert.deepEqual(inOrder(f('2', '2004-01-01'), [{ id: '5', out: '', year: '1999' }, ...all]).map(x => x.id), ['3', '1', '4', '5']);
  assert.deepEqual(inOrder(f('2', '2004-01-01'), [{ id: '5', name: 'Avatar 5', out: '2031-12-01' }, { id: '4', name: 'Avatar 4', out: '', year: '2018' }]).map(x => x.id), ['4', '5']);
  assert.deepEqual(inOrder(f('2', '2004-01-01'), all, '4').map(x => x.id), ['4', '1', '3']);
});

test('a person’s films leave out series, shorts and being filmed as oneself', () => {
  const b = (i, name, kinds, more = {}) => Object.fromEntries(Object.entries({ i, name, kinds, links: 5, roles: 'a', day: '2000-01-01T00:00:00Z', ...more }).map(([k, v]) => [k, { value: String(v) }])), now = new Date(2027, 0, 2);
  const got = works([b('tt1', 'Film', 'Q11424'), b('tt2', 'Series', 'Q5398426'), b('tt3', 'Short', 'Q11424 Q24862'), b('tt4', 'About me', 'Q93204'), b('tt5', 'My documentary', 'Q93204', { roles: 'a d' }), b('tt6', 'Next', 'Q11424', { day: '2027-05-01T00:00:00Z', links: 9 }), b('x', 'Bad', 'Q11424'), b('tt7', 'Nobody knows', 'Q11424', { links: 0 })], now);
  assert.deepEqual(got.map(f => [f.id, f.later]), [['tt6', true], ['tt1', false], ['tt5', false]]);
});
test('collections have a short name and run from the first film to the last', () => {
  const f = (name, out, rating = 8) => ({ name, out, year: out.slice(0, 4), rating });
  assert.equal(setName([f('The Godfather', '1972-03-15'), f('The Godfather Part II', '1974-12-12')]), 'The Godfather');
  assert.equal(setName([f('Dune: Part One', '2021-09-03'), f('Dune: Part Two', '2024-02-27')]), 'Dune');
  assert.equal(setName([f('Batman Begins', '2005-06-15'), f('The Dark Knight', '2008-07-18')]), 'Batman Begins');
  assert.deepEqual(byDay([f('C', '', 0), f('B', '2004-01-01'), f('A', '2001-01-01')]).map(x => x.name), ['A', 'B', 'C']);
});

test('the year in review leaves out pages with nothing to say', () => {
  const m = (title, at, extra = {}, info = {}) => ({ title, watchedAt: at, extra, info: { mins: 100, genres: ['Drama'], cast: [], director: [], ...info } }), d = mo => new Date(2026, mo, 5).getTime();
  assert.deepEqual(storyPages([], 2026), []);
  assert.deepEqual(storyPages([m('A', d(1))], 2026).map(p => p.kind), ['start', 'time', 'genre', 'end']);
  const all = storyPages([m('A', d(1), { rating: 5 }, { director: ['X'], mins: 190 }), m('B', d(2), { rating: 2 }, { director: ['X'] }), m('C', new Date(2025, 1, 1).getTime())], 2026);
  assert.deepEqual(all.map(p => p.kind), ['start', 'time', 'genre', 'months', 'person', 'longest', 'best', 'end']);
  assert.equal(all[4].role, 'director'); assert.equal(all[5].film.title, 'A'); assert.deepEqual(all[6].films.map(f => f.title), ['A']);
  assert.deepEqual([new Date(2026, 11, 3), new Date(2027, 0, 2), new Date(2027, 4, 1)].map(lookBack), [2026, 2026, 0]);
});

test('the diary puts every viewing on its day', () => {
  const at = (y, mo, d) => new Date(y, mo, d, 12).getTime(), a = { id: 'a', watchedAt: at(2026, 11, 31), extra: { seen: [at(2026, 1, 28), at(2026, 1, 28) + 5] }, info: { mins: 100 } }, b = { id: 'b', watchedAt: at(2026, 11, 31) }, c = { id: 'c', watchedAt: 1 };
  const got = diary([a, b, c]);
  assert.deepEqual(got.map(x => [x.year, x.month, x.days.length]), [[2026, 11, 31], [2026, 1, 28]]);
  assert.deepEqual(got[0].days[30].map(m => m.id), ['a', 'b']); assert.equal(got[1].days[27].length, 1);
});
test('the battle finds the order someone has in mind', () => {
  const all = Array.from({ length: 12 }, (_, i) => ({ id: 'm' + i, watchedAt: 2e12 })); let b = {}, seed = 7; const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  assert.equal(nextPair(all.slice(0, 1), b), null);
  for (let i = 0; i < 80; i++) { const [x, y] = nextPair(all, b, rand); assert.notEqual(x, y); b = fight(b, x, y, +x.id.slice(1) < +y.id.slice(1) ? 1 : 0); }
  const order = ranking(all, b).map(m => +m.id.slice(1)); assert.equal(order.length, 12);
  assert.ok(order.slice(0, 3).every(n => n < 5), order.join()); assert.ok(order.every((n, i) => Math.abs(n - i) < 5), order.join());
  assert.deepEqual(readBattle(JSON.parse(JSON.stringify(b))), b); assert.equal(readBattle({ score: { x: ['bad', 1] } }), null); assert.equal(readBattle(undefined), null);
});

test('Egyptian movies are found by their Arabic name, and missing posters by their id', async () => {
  const { rows: shelves, movies: rows } = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../egypt.json', import.meta.url))), { OWN } = await import('../posters.js'), { existsSync, readdirSync } = await import('node:fs');
  assert.equal(norm('أنا لا أَكذِبُ'), norm('انا لا اكذب')); assert.equal(norm('سلمى'), norm('سلمي')); assert.equal(norm('Amélie'), 'amelie');
  const all = [['tt1', 'كارما', '', '1999'], ['tt2', 'كارما الثانية', '', '2001'], ['tt3', 'كارما', '', '2018']];
  assert.deepEqual(findArabic('كارما', all).map(f => f.id), ['tt1', 'tt3', 'tt2']);
  assert.equal(match('كارما 2018', findArabic('كارما 2018', all)).id, 'tt3');
  assert.deepEqual(findArabic('', all), []);
  const ids = new Set(rows.map(r => r[0])); assert.ok(shelves.length > 15 && shelves.every(([name, list]) => name && list.length >= 10 && list.every(id => ids.has(id))));
  const shows = JSON.parse(await (await import('node:fs/promises')).readFile(new URL('../shows.json', import.meta.url)));
  assert.ok(shows.every(r => /^tt\d+$/.test(r[0]) && r[1]) && new Set(shows.map(r => r[0])).size === shows.length); assert.equal(findArabic('صراع العروش', shows)[0].name, 'Game of Thrones');
  assert.ok(rows.length > 1500 && rows.every(r => /^tt\d+$/.test(r[0]) && r[1]));
  assert.deepEqual(readdirSync(new URL('../posters', import.meta.url)).sort(), [...OWN].map(id => id + '.webp').sort());
  const [id] = OWN; assert.equal(poster(`https://images.metahub.space/poster/small/${id}/img`), `posters/${id}.webp`);
  assert.equal(poster('https://images.metahub.space/poster/small/tt1/img'), 'https://images.metahub.space/poster/small/tt1/img'); assert.equal(poster(null), null); assert.equal(poster('data:image/png;base64,a'), 'data:image/png;base64,a');
  assert.ok(existsSync(new URL('../posters/' + id + '.webp', import.meta.url)));
});
