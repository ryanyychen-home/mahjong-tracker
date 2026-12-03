import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { playerNameKey, comparePlayerNames } from '../public/player-name.js';

test('name comparison normalizes case, whitespace, and full-width characters', () => {
  assert.equal(playerNameKey('  ＡＬＩＣＥ  Chen '), 'alice chen');
  assert.equal(playerNameKey('小明'), playerNameKey(' 小明 '));
});

test('profile choices sort alphabetically regardless of case, spacing, or full-width letters', () => {
  const players = ['UU', 'Pei', 'Grace Y', 'Grace', 'brian', ' Ａｌｘ '].map((name, index) => ({
    name,
    id: String(index),
  }));
  assert.deepEqual(
    players.sort(comparePlayerNames).map((p) => p.name),
    [' Ａｌｘ ', 'brian', 'Grace', 'Grace Y', 'Pei', 'UU'],
  );
});

test('duplicate names are rejected without changing identity, including simultaneous requests', async (t) => {
  const { server, db } = createApp({
    dbPath: ':memory:',
    password: 'name-test-password',
    secure: false,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body) => {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.get('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      return { status: response.status, value: await response.json() };
    };
  };
  const first = client(),
    second = client();
  assert.equal((await first('players', { name: 'Alice Chen' })).status, 200);
  const original = (await first('state')).value.playerId;
  for (const name of ['Alice Chen', ' alice chen ', 'ＡＬＩＣＥ  ＣＨＥＮ']) {
    const duplicate = await second('players', { name });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.value.error, /姓名已被使用/);
  }
  assert.equal((await first('state')).value.playerId, original);
  assert.equal((await second('state')).value.playerId, null);
  assert.equal((await second('players', { name: '小明' })).status, 200);
  const secondId = (await second('state')).value.playerId;
  assert.equal((await second('players', { name: '小明 ' })).status, 409);
  assert.equal((await second('state')).value.playerId, secondId);
  const races = await Promise.all([
    first('players', { name: 'New Player' }),
    second('players', { name: 'ＮＥＷ  ＰＬＡＹＥＲ' }),
  ]);
  assert.deepEqual(races.map((result) => result.status).sort(), [200, 409]);
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM players WHERE name_key=?').get('new player').n,
    1,
  );
});

test('existing duplicate profiles survive migration and reserve their normalized name', async (t) => {
  const { DatabaseSync } = await import('node:sqlite');
  const { mkdtempSync, readFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'mahjong-name-migration-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'old.sqlite');
  const old = new DatabaseSync(file);
  old.exec(readFileSync(new URL('../migrations/001_initial.sql', import.meta.url), 'utf8'));
  old.exec(
    "CREATE TABLE migrations(name TEXT PRIMARY KEY); INSERT INTO migrations VALUES('001_initial'); INSERT INTO players(id,name) VALUES('one','Ａlice'),('two',' Alice ')",
  );
  old.close();
  const { db } = createApp({ dbPath: file, password: 'migration-password' });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players').get().n, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players WHERE name_key=?').get('alice').n, 1);
  db.close();
});
