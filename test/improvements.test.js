import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { moneyMicros, formatMoney } from '../public/money.js';
import { playerTotals } from '../public/stats.js';
import { pointsFromForm } from '../public/session-ui.js';

test('win/loss selection and exact money conversion with varying multipliers', () => {
  const form = (outcome, magnitude) =>
    new Map([
      ['outcome', outcome],
      ['magnitude', magnitude],
    ]);
  assert.equal(pointsFromForm(form('win', '100')), '100');
  assert.equal(pointsFromForm(form('loss', '100')), '-100');
  assert.equal(pointsFromForm(form('zero', '')), '0');
  assert.throws(() => pointsFromForm(form('win', '-100')));
  assert.throws(() => pointsFromForm(form('loss', '')));
  assert.throws(() => pointsFromForm(form('win', '1.5')));
  assert.throws(() => pointsFromForm(form('loss', '1.0')));
  assert.equal(formatMoney(moneyMicros(10000, 2500)), '贏 +$25.00');
  assert.equal(formatMoney(moneyMicros(-1, 2500)), '輸 −$0.0025');
  assert.equal(formatMoney(moneyMicros(1, 1)), '贏 +$0.000001');
  const state = {
    sessions: [
      {
        status: 'settled',
        multiplier_units: 2500,
        participants: [{ id: 'a', points: 10000, rounds: 2 }],
      },
      {
        status: 'settled',
        multiplier_units: 5000,
        participants: [{ id: 'a', points: -10000, rounds: 1 }],
      },
      {
        status: 'settled',
        deleted_at: '2026-12-02',
        multiplier_units: 10000,
        participants: [{ id: 'a', points: 99999, rounds: 4 }],
      },
    ],
  };
  const t = playerTotals(state, { id: 'a' });
  assert.equal(t.points, 0);
  assert.equal(formatMoney(t.money), '輸 −$25.00');
  assert.equal(t.rounds, 3);
});

test('configurable scoring, result deletion tombstones, and concurrent session removal', async (t) => {
  const { server, db } = createApp({
    dbPath: ':memory:',
    password: 'improvements-test-password',
    secure: false,
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const homepage = await fetch(new URL('/', base));
  assert.equal(homepage.headers.get('cache-control'), 'no-store');
  const html = await homepage.text();
  const entry = html.match(/src="(\/app\.js\?v=([a-f0-9]+))"/);
  assert.ok(entry, 'HTML must request versioned application code');
  assert.ok(html.includes(`/style.css?v=${entry[2]}`));
  assert.ok(html.includes(`/theme.js?v=${entry[2]}`));
  const script = await fetch(new URL(entry[1], base));
  assert.equal(script.headers.get('cache-control'), 'no-store');
  const source = await script.text();
  assert.ok(source.includes(`./session-ui.js?v=${entry[2]}`));
  assert.ok(source.includes(`./money.js?v=${entry[2]}`));
  const cssResponse = await fetch(new URL(`/style.css?v=${entry[2]}`, base));
  const css = await cssResponse.text();
  const tileResponse = await fetch(new URL(`/mahjong-tiles-light.svg?v=${entry[2]}`, base));
  assert.equal(tileResponse.headers.get('content-type'), 'image/svg+xml');
  assert.ok(css.includes('data:image/svg+xml,' + encodeURIComponent(await tileResponse.text())));
  const client = () => {
    let cookie = '';
    return async (path, body, status = 200) => {
      const r = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (r.headers.get('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0];
      const value = await r.json();
      assert.equal(r.status, status, JSON.stringify(value));
      return value;
    };
  };
  const admin = client(),
    player = client();
  await admin('admin/login', { password: 'improvements-test-password' });
  await player('players', { name: '測試' });
  const pid = (await player('state')).playerId;
  await admin('sessions', { date: '2026-12-02', title: 'defaults' });
  let state = await admin('state');
  let s = state.sessions[0];
  assert.equal(s.base_units, 300);
  assert.equal(s.tai_units, 100);
  assert.equal(s.multiplier_units, 2500);
  const path = `sessions/${s.id}`;
  db.prepare("UPDATE sessions SET recording_mode='total' WHERE id=?").run(s.id);
  await player(path + '/delete', { version: 0, revision: 0 }, 403);
  await player(path + '/join', {});
  await admin(path + '/delete', { version: 0, revision: 0 }, 409);
  await admin(path + '/settings', { version: 0, base: '5', tai: '2', multiplier: '0.125' });
  s = (await admin('state')).sessions[0];
  assert.equal(s.base_units, 500);
  assert.equal(s.tai_units, 200);
  assert.equal(s.multiplier_units, 1250);
  assert.equal(s.total_rounds, 1);
  await admin(path + '/settings', { version: 1, multiplier: '0' }, 400);
  await admin(path + '/settings', { version: 1, multiplier: '0.00001' }, 400);
  await admin(path + '/settings', { version: 1, base: '-1' }, 400);
  await player(path + '/result', { points: '100', rounds: 1, version: 0 });
  await player(path + '/delete-result', { playerId: pid, version: 0 }, 409);
  await admin(path + '/delete-result', { playerId: pid, version: 0 }, 409);
  await admin(path + '/delete-result', { playerId: pid, version: 1 });
  s = (await admin('state')).sessions[0];
  assert.equal(s.participants[0].points, null);
  assert.equal(s.participants[0].result_version, 2);
  await player(path + '/result', { points: '5', rounds: 1, version: 0 }, 409);
  await player(path + '/result', { points: '0', rounds: 1, version: 2 });
  await admin(path + '/settings', { version: 1, totalRounds: 1, finalized: true });
  await admin(path + '/settle', { version: 2, acknowledgeWarning: true });
  s = (await admin('state')).sessions[0];
  await admin(path + '/delete-result', { playerId: pid, version: 3 }, 409);
  await admin(path + '/delete', { version: s.version, revision: s.revision });
  assert.equal((await admin('state')).sessions.length, 0);
  assert.ok(db.prepare('SELECT deleted_at FROM sessions WHERE id=?').get(s.id).deleted_at);
  await player(path + '/join', {}, 404);
  await admin(path + '/delete', { version: s.version, revision: s.revision }, 404);
  await admin('sessions', {
    date: '2026-12-02',
    title: 'active',
    base: '6',
    tai: '2',
    multiplier: '0.5',
  });
  s = (await admin('state')).sessions[0];
  await admin(`sessions/${s.id}/delete`, { version: s.version, revision: s.revision });
  assert.equal((await admin('state')).sessions.length, 0);
});

test('migration preserves existing players, sessions and results', async (t) => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'mahjong-migration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(readFileSync(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8'));
  old.exec(
    "CREATE TABLE migrations(name TEXT PRIMARY KEY); INSERT INTO migrations VALUES('001_initial'); INSERT INTO players(id,name) VALUES('p','玩家'); INSERT INTO sessions(id,date,status,total_rounds,finalized) VALUES('s','2026-12-02','settled',1,1); INSERT INTO participation VALUES('s','p'); INSERT INTO results VALUES('s','p',0,1,1)",
  );
  old.close();
  let app = createApp({ dbPath: file, password: 'migration-password' });
  let s = app.db.prepare('SELECT * FROM sessions').get();
  assert.equal(s.status, 'settled');
  assert.equal(s.recording_mode, 'ranges');
  assert.equal(s.multiplier_units, 2500);
  assert.equal(app.db.prepare('SELECT points FROM results').get().points, 0);
  assert.equal(app.db.prepare('SELECT note FROM results').get().note, '');
  app.db.close();
  app = createApp({ dbPath: file, password: 'migration-password' });
  assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM migrations').get().n, 17);
  assert.equal(app.db.prepare('SELECT rounds_played FROM game_results').get().rounds_played, 4);
  assert.equal(app.db.prepare('SELECT title FROM players').get().title, '');
  assert.equal(app.db.prepare('SELECT title_color FROM players').get().title_color, 'lavender');
  assert.equal(
    app.db.prepare('SELECT start_time FROM sessions WHERE id=?').get('s').start_time,
    null,
  );
  app.db.close();
});
