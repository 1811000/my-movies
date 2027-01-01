import test from 'node:test';
import assert from 'node:assert/strict';
import { service } from './local.mjs';

const A = 'ABCD2345ABCD2345', B = 'ZZZZ2345ABCD2345';
const film = (title, more) => ({ title, watchedAt: null, photo: null, added: 1, ...more });
const client = () => {
  const run = service();
  return async (path, body) => {
    const r = await run(new Request('https://x' + path, { method: 'POST', body: JSON.stringify(body) }));
    return { status: r.status, ...await r.json() };
  };
};

test('two devices see each other’s adds, edits and removals', async () => {
  const post = client();
  assert.equal((await post('/create', { code: A })).status, 200);
  const one = await post('/sync', { code: A, since: 0, changes: [{ id: 'm1', movie: film('Heat') }] });
  assert.deepEqual(one.changes, []);
  let two = await post('/sync', { code: A, since: 0, changes: [] });
  assert.equal(two.changes[0].movie.title, 'Heat');
  await post('/sync', { code: A, since: two.cursor, changes: [{ id: 'm1', movie: film('Heat', { watchedAt: 5 }) }] });
  const back = await post('/sync', { code: A, since: one.cursor, changes: [] });
  assert.equal(back.changes[0].movie.watchedAt, 5);
  await post('/sync', { code: A, since: back.cursor, changes: [{ id: 'm1', movie: null }] });
  assert.deepEqual((await post('/sync', { code: A, since: back.cursor, changes: [] })).changes, [{ id: 'm1', movie: null }]);
});

test('paging returns everything once', async () => {
  const post = client();
  await post('/create', { code: A });
  for (let i = 0; i < 20; i++) await post('/sync', { code: A, since: 0, changes: [{ id: 'm' + i, movie: film('F' + i) }] });
  const seen = [];
  let r = { cursor: 0, more: true };
  while (r.more) { r = await post('/sync', { code: A, since: r.cursor, changes: [] }); seen.push(...r.changes.map(c => c.id)); }
  assert.equal(seen.length, 20);
  assert.equal(new Set(seen).size, 20);
});

test('lists stay apart, wrong codes and bad movies are refused', async () => {
  const post = client();
  await post('/create', { code: A });
  await post('/create', { code: B });
  await post('/sync', { code: A, since: 0, changes: [{ id: 'm1', movie: film('Heat') }] });
  assert.deepEqual((await post('/sync', { code: B, since: 0, changes: [] })).changes, []);
  for (const code of ['ABCD2345ABCD2346', 'short', undefined]) assert.equal((await post('/sync', { code, since: 0 })).error, 'no_list');
  assert.equal((await post('/create', { code: A })).status, 507);
  for (const movie of [film(''), film('x', { photo: 'javascript:alert(1)' }), film('x', { photo: 'data:image/png;base64,' + 'A'.repeat(1500000) }), {}, undefined])
    assert.equal((await post('/sync', { code: A, since: 0, changes: [{ id: 'm2', movie }] })).status, 400);
});

test('the number of lists is capped', async () => {
  const post = client(), codes = [...'0123456789A'].map(c => c.repeat(16));
  const got = [];
  for (const code of codes) got.push((await post('/create', { code })).status);
  assert.deepEqual(got, [...Array(10).fill(200), 507]);
});

test('stars and notes travel, unknown extras do not, older apps send none', async () => {
  const post = client();
  await post('/create', { code: A });
  await post('/sync', { code: A, since: 0, changes: [{ id: 'm1', movie: film('Heat', { extra: { imdb: 'tt0113277', rating: 4.5, note: 'Wow', junk: 1 } }) }, { id: 'm2', movie: film('Up') }] });
  const { changes } = await post('/sync', { code: A, since: 0, changes: [] });
  assert.deepEqual(changes[0].movie.extra, { imdb: 'tt0113277', rating: 4.5, note: 'Wow' });
  assert.equal('extra' in changes[1].movie, false);
});
