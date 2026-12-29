// The service on a local SQLite database, for tests: import { service }, or run it to serve port 8392.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import worker from './worker.js';

export function service() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  // D1 binds ?1-style parameters by position; node:sqlite wants them by name.
  const stmt = (sql, args = []) => {
    const s = db.prepare(sql), p = /\?1/.test(sql) ? [Object.fromEntries(args.map((a, i) => ['?' + (i + 1), a]))] : args;
    return { bind: (...a) => stmt(sql, a), first: async () => s.get(...p) ?? null, all: async () => ({ results: s.all(...p) }), run: async () => ({ meta: { changes: Number(s.run(...p).changes) } }) };
  };
  const env = { LIMIT: { limit: async () => ({ success: true }) }, DB: { prepare: stmt, batch: async all => { for (const s of all) await s.run(); } } };
  return request => worker.fetch(request, env);
}

if (process.argv[1]?.endsWith('local.mjs')) {
  const run = service();
  createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const r = await run(new Request('http://x' + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
    res.writeHead(r.status, { ...Object.fromEntries(r.headers), 'access-control-allow-origin': '*' });
    res.end(await r.text());
  }).listen(8392, '127.0.0.1');
}
