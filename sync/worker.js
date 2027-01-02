// Keeps one movie list the same on several devices. Whoever has a list's code can read and change it.
// The last change to arrive wins. A removed movie stays as a row without data, so other devices remove it too.
const CORS = { 'Access-Control-Allow-Origin': 'https://1811000.github.io', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' };
const MAX_LISTS = 10, MAX_MOVIES = 1000, MAX_MOVIE = 1500000, MAX_BODY = 8000000, PAGE = 8;

const reply = (body, status = 200) => Response.json(body, { status, headers: CORS });
const time = n => Number.isFinite(n) && n > 0;

// What the person added to a movie: which film it is, stars, a note. Anything else is left out.
function cleanExtra(e) {
  const o = {};
  if (/^tt\d{1,12}$/.test(e?.imdb)) o.imdb = e.imdb;
  if (e?.rating >= .5 && e.rating <= 5) o.rating = e.rating;
  if (typeof e?.note === 'string' && e.note) o.note = e.note.slice(0, 2000);
  if (time(e?.pin)) o.pin = e.pin;
  const seen = Array.isArray(e?.seen) ? e.seen.filter(time).slice(-100) : [];   // earlier times it was watched
  if (seen.length) o.seen = seen;
  return o;
}

function clean(m) {
  if (!m || typeof m.title !== 'string' || !m.title.trim() || m.title.length > 200 || !time(m.added)) return null;
  if (m.watchedAt !== null && !time(m.watchedAt)) return null;
  if (m.photo !== null && !(typeof m.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z\d+/=]+$/.test(m.photo))) return null;
  const data = JSON.stringify({ title: m.title, watchedAt: m.watchedAt, photo: m.photo, added: m.added, ...(m.extra && { extra: cleanExtra(m.extra) }) });
  return data.length <= MAX_MOVIE ? data : null;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (request.method !== 'POST') return reply({ error: 'not_found' }, 404);
    if (!(await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' })).success) return reply({ error: 'busy' }, 429);
    if (Number(request.headers.get('Content-Length')) > MAX_BODY) return reply({ error: 'too_big' }, 413);
    let body;
    try { body = await request.json(); } catch { return reply({ error: 'bad_request' }, 400); }
    if (!/^[0-9A-HJKMNP-TV-Z]{16}$/.test(body?.code)) return reply({ error: 'no_list' }, 404);
    // Only a hash of the code is stored.
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.code));
    const list = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');

    if (new URL(request.url).pathname === '/create') {
      const made = await env.DB.prepare('INSERT INTO lists (id) SELECT ?1 WHERE (SELECT COUNT(*) FROM lists) < ?2 ON CONFLICT DO NOTHING').bind(list, MAX_LISTS).run();
      return made.meta.changes ? reply({ ok: true }) : reply({ error: 'no_room' }, 507);
    }

    if (!await env.DB.prepare('SELECT 1 FROM lists WHERE id = ?').bind(list).first()) return reply({ error: 'no_list' }, 404);
    const changes = Array.isArray(body.changes) ? body.changes : [], since = Number.isSafeInteger(body.since) ? body.since : 0;
    if (changes.length > PAGE) return reply({ error: 'bad_request' }, 400);
    const writes = [];
    for (const c of changes) {
      const data = c?.movie === null ? null : clean(c?.movie);
      if (!/^[\w-]{1,64}$/.test(c?.id) || (c.movie !== null && !data)) return reply({ error: 'bad_movie' }, 400);
      writes.push(env.DB.prepare('INSERT INTO movies (list, id, data, seq) VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(seq), 0) + 1 FROM movies)) ON CONFLICT (list, id) DO UPDATE SET data = excluded.data, seq = excluded.seq').bind(list, c.id, data));
    }
    if (writes.length) {
      const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM movies WHERE list = ? AND data IS NOT NULL').bind(list).first();
      if (n + changes.filter(c => c.movie).length > MAX_MOVIES + PAGE) return reply({ error: 'full' }, 507);
      await env.DB.batch(writes);
    }
    const { results } = await env.DB.prepare('SELECT id, data, seq FROM movies WHERE list = ? AND seq > ? ORDER BY seq LIMIT ?').bind(list, since, PAGE).all();
    const mine = new Set(changes.map(c => c.id));
    return reply({
      // A device doesn't need its own changes sent back.
      changes: results.filter(r => !mine.has(r.id)).map(r => ({ id: r.id, movie: r.data && JSON.parse(r.data) })),
      cursor: results.at(-1)?.seq ?? since,
      more: results.length === PAGE
    });
  }
};
