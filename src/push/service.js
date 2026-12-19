import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPushSender, tokenDigest, webPushTransport } from './sender.js';

export function createSenderServer({ db, apps, send }) {
  if (!apps || !Object.keys(apps).length)
    throw new Error('At least one sender application is required');
  const tokens = new Set();
  for (const [id, app] of Object.entries(apps)) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error('Invalid sender app ID');
    const origin = new URL(app.origin);
    if (origin.origin !== app.origin || !['https:', 'http:'].includes(origin.protocol))
      throw new Error('Invalid sender app origin');
    if (tokens.has(app.token)) throw new Error('Sender application tokens must be unique');
    tokens.add(app.token);
    if (!app.token || app.token.length < 32)
      throw new Error('Each sender app requires a token of at least 32 characters');
    app.send = send || webPushTransport(app.vapid);
  }
  const sender = createPushSender({ db, apps, send: (s, p, t, app) => app.send(s, p, t) });
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (req.url === '/health' && req.method === 'GET') {
        res.end('{"ok":true}');
        return;
      }
      const digest = tokenDigest(req.headers.authorization?.replace(/^Bearer /, '') || '');
      const match = Object.entries(apps).find(([, app]) =>
        timingSafeEqual(digest, tokenDigest(app.token)),
      );
      if (!match) throw Object.assign(new Error('Unauthorized'), { status: 401 });
      if (req.method !== 'POST' || req.url !== '/v1/commands')
        throw Object.assign(new Error('Not found'), { status: 404 });
      if (!req.headers['content-type']?.startsWith('application/json'))
        throw Object.assign(new Error('JSON required'), { status: 415 });
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (Buffer.byteLength(raw) > 65536)
          throw Object.assign(new Error('Too large'), { status: 413 });
      }
      let command;
      try {
        command = JSON.parse(raw);
      } catch {
        throw Object.assign(new Error('Invalid JSON'), { status: 400 });
      }
      res.end(JSON.stringify(sender.execute(match[0], command)));
    } catch (error) {
      res.statusCode = error.status || 500;
      res.end(JSON.stringify({ error: error.status ? error.message : 'Sender unavailable' }));
    }
  });
  server.requestTimeout = 15000;
  let timer;
  server.once('listening', () => {
    timer = setInterval(
      () => sender.drain().catch(() => console.error('Push queue processing failed')),
      1000,
    );
    timer.unref();
  });
  server.once('close', () => {
    clearInterval(timer);
    sender.stop();
  });
  return { server, sender };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const path = process.env.PUSH_DB_PATH || '/data/push.sqlite';
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000');
  const apps = JSON.parse(readFileSync(process.env.PUSH_APPS_FILE, 'utf8'));
  const { server } = createSenderServer({ db, apps });
  server.listen(Number(process.env.PORT || 3001), process.env.APP_HOST || '0.0.0.0');
  process.on('SIGTERM', () => server.close(() => db.close()));
}
