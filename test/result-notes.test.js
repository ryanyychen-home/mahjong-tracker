import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { renderSession, resultFields } from '../public/session-ui.js';

test('result notes are optional, public, safely rendered, versioned, and locked after settlement', async (t) => {
  const password = 'result-notes-test-password';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  const client = () => {
    let cookie = '';
    return async (path, body, expected = 200) => {
      const response = await fetch(base + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.has('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      assert.equal(response.status, expected, JSON.stringify(data));
      return data;
    };
  };
  const admin = client(),
    a = client(),
    b = client(),
    visitor = client();
  await admin('admin/login', { password });
  await a('players', { name: '心得甲' });
  await b('players', { name: '心得乙' });
  const aid = (await a('state')).playerId;
  await admin('sessions', { date: '2026-12-02', title: '心得測試', totalRounds: 1 });
  let s = (await a('state')).sessions[0];
  const path = `sessions/${s.id}`;
  db.prepare("UPDATE sessions SET recording_mode='total' WHERE id=?").run(s.id);
  await a(path + '/join', {});
  await b(path + '/join', {});
  const entry = (version, note) => ({
    points: '0',
    rounds: 1,
    version,
    ...(note === undefined ? {} : { note }),
  });
  for (const note of [null, 42, '字'.repeat(501)]) await a(path + '/result', entry(0, note), 400);
  const note = '第一將胡了！\n</textarea><img src=x onerror=alert(1)>';
  await a(path + '/result', entry(0, note));
  await b(path + '/result', entry(0));
  s = (await visitor('state')).sessions[0];
  const saved = s.participants.find((p) => p.id === aid);
  assert.equal(saved.note, note);
  assert.equal(s.participants.find((p) => p.id !== aid).note, '');
  const html = renderSession(
    s,
    { playerId: null, admin: false },
    { amount: String, number: String },
  );
  assert.match(html, /心得/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img|<script/);
  assert.match(resultFields(s, saved), /&lt;\/textarea&gt;/);
  await b(path + '/result', { ...entry(1, '別人的心得'), playerId: aid }, 403);
  await a(path + '/result', entry(0, '過期內容'), 409);
  await a(path + '/result', entry(1));
  assert.equal(
    (await visitor('state')).sessions[0].participants.find((p) => p.id === aid).note,
    note,
  );
  await a(path + '/result', entry(2, '字'.repeat(500)));
  await a(path + '/result', entry(3, ''));
  assert.equal(
    (await visitor('state')).sessions[0].participants.find((p) => p.id === aid).note,
    '',
  );
  await admin(path + '/result', { ...entry(4, '管理員修正心得'), playerId: aid });
  await admin(path + '/settings', { version: s.version, totalRounds: 1, finalized: true });
  await admin(path + '/settle', { version: s.version + 1, acknowledgeWarning: true });
  await a(path + '/result', entry(5, '結算後修改'), 409);
  s = (await visitor('state')).sessions[0];
  assert.equal(s.participants.find((p) => p.id === aid).note, '管理員修正心得');
  assert.match(
    renderSession(s, { playerId: aid, admin: false }, { amount: String, number: String }),
    /管理員修正心得/,
  );
  await admin(path + '/reopen', { version: s.version });
  await a(path + '/delete-result', { playerId: aid, version: 5 });
  assert.equal(
    (await visitor('state')).sessions[0].participants.find((p) => p.id === aid).note,
    '',
  );
  await a(path + '/result', entry(6));
  assert.equal(
    (await visitor('state')).sessions[0].participants.find((p) => p.id === aid).note,
    '',
  );
});
