import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pacificDate, sessionPhase, sessionStartTime } from '../public/session-time.js';
import { createApp } from '../src/server.js';
import { renderSession, sessionSettingsPanel } from '../public/session-ui.js';

test('session date defaults to Los Angeles rather than UTC or the device timezone', () => {
  assert.equal(pacificDate(new Date('2026-12-03T07:59:59Z')), '2026-12-02');
  assert.equal(pacificDate(new Date('2026-12-03T08:00:00Z')), '2026-12-03');
  assert.equal(pacificDate(new Date('2026-06-01T06:59:59Z')), '2026-05-31');
  assert.equal(pacificDate(new Date('2026-06-01T07:00:00Z')), '2026-06-01');
});

test('future sessions become active at 8am Pacific, including both DST transition dates', () => {
  for (const [date, cutoff] of [
    ['2026-03-07', '2026-03-07T16:00:00Z'],
    ['2026-03-08', '2026-03-08T15:00:00Z'],
    ['2026-10-31', '2026-10-31T15:00:00Z'],
    ['2026-11-01', '2026-11-01T16:00:00Z'],
  ]) {
    const session = { date, status: 'active' };
    assert.equal(sessionPhase(session, new Date(Date.parse(cutoff) - 1)), 'future', date);
    assert.equal(sessionPhase(session, new Date(cutoff)), 'active', date);
    assert.equal(sessionPhase(session, new Date(Date.parse(cutoff) + 86400000)), 'active', date);
  }
  const now = new Date('2026-12-03T12:00:00Z');
  assert.equal(sessionPhase({ date: '2026-12-04', status: 'active' }, now), 'future');
  assert.equal(sessionPhase({ date: '2026-12-02', status: 'active' }, now), 'active');
  assert.equal(sessionPhase({ date: '2026-12-04', status: 'settled' }, now), 'settled');
});

test('optional start times respect Pacific DST and never revert during the repeated fall hour', () => {
  const winter = { date: '2026-12-03', start_time: '19:30', status: 'active' };
  assert.equal(sessionPhase(winter, new Date('2026-12-04T03:29:59Z')), 'future');
  assert.equal(sessionPhase(winter, new Date('2026-12-04T03:30:00Z')), 'active');
  const summer = { date: '2026-06-01', start_time: '19:30', status: 'active' };
  assert.equal(sessionPhase(summer, new Date('2026-06-02T02:29:59Z')), 'future');
  assert.equal(sessionPhase(summer, new Date('2026-06-02T02:30:00Z')), 'active');
  assert.equal(sessionStartTime({ date: '2026-03-08', start_time: '02:30' }), null);
  const repeated = { date: '2026-11-01', start_time: '01:30', status: 'active' };
  assert.equal(sessionStartTime(repeated), Date.parse('2026-11-01T08:30:00Z'));
  assert.equal(sessionPhase(repeated, new Date('2026-11-01T09:00:00Z')), 'active');
  assert.equal(
    sessionStartTime({ date: '2026-12-03', start_time: '00:00' }),
    Date.parse('2026-12-03T08:00:00Z'),
  );
});

test('admins schedule future sessions, validate start times, and players pre-join without reporting early', async (t) => {
  const password = 'future-sessions-test-123';
  const { server, db } = createApp({ dbPath: ':memory:', password, secure: false });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.close();
    db.close();
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    let cookie = '';
    return async (path, body, expectedStatus = 200) => {
      const response = await fetch(`${origin}/api/${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.headers.get('set-cookie'))
        cookie = response.headers.get('set-cookie').split(';')[0];
      const data = await response.json();
      assert.equal(response.status, expectedStatus, JSON.stringify(data));
      return data;
    };
  };
  const admin = client();
  const player = client();
  await admin('state');
  await admin('admin/login', { password });
  await admin('sessions', {
    date: '2099-12-03',
    title: '未來牌局',
    totalRounds: 2,
    startTime: '19:30',
  });
  await admin('sessions', { date: '2099-12-03', title: '無效時間', startTime: '24:00' }, 400);
  await admin('sessions', { date: '2026-03-08', title: '不存在的時間', startTime: '02:30' }, 400);
  const session = (await admin('state')).sessions[0];
  await player('players', { name: '預先加入的玩家' });
  await player(`sessions/${session.id}/join`, {});
  await player(`sessions/${session.id}/join`, {});
  const updated = (await player('state')).sessions[0];
  assert.equal(sessionPhase(updated), 'future');
  assert.equal(updated.participants.length, 1);
  assert.equal(updated.participants[0].points, null);
  assert.equal(updated.base_units, 300);
  assert.equal(updated.multiplier_units, 2500);
  assert.equal(updated.start_time, '19:30');
  await player(
    `sessions/${session.id}/date`,
    { date: '2099-12-03', startTime: '10:00', version: 0 },
    403,
  );
  const playerId = (await player('state')).playerId;
  await player(`sessions/${session.id}/result`, { points: '0', rounds: 1, version: 0 }, 400);
  await admin(
    `sessions/${session.id}/result`,
    { playerId, points: '0', rounds: 1, version: 0 },
    400,
  );
  await admin(`sessions/${session.id}/settle`, { version: 0, acknowledgeWarning: true }, 400);
  const html = renderSession(
    updated,
    { playerId, admin: true, sessions: [updated] },
    { amount: String },
  );
  assert.doesNotMatch(
    html,
    /data-result-form|data-action="edit-result"|data-action="settle"|data-action="reopen"/,
  );
  assert.doesNotMatch(html, /刪除未來牌局/);
  assert.match(sessionSettingsPanel(updated, { admin: true }), /刪除未來牌局/);
  assert.match(html, /data-action="settings"/);
  assert.match(html, /data-action="leave"/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM results').get().n, 0);
  await admin(`sessions/${session.id}/date`, { date: '2000-01-01', version: 0 });
  assert.equal((await admin('state')).sessions[0].start_time, '19:30');
  await admin(`sessions/${session.id}/date`, { date: '2000-01-01', startTime: null, version: 1 });
  assert.equal((await admin('state')).sessions[0].start_time, null);
  await admin(
    `sessions/${session.id}/date`,
    { date: '2000-01-01', startTime: '09:00', version: 1 },
    409,
  );
  await player(`sessions/${session.id}/result`, {
    points: '0',
    startGame: 1,
    endGame: 1,
    version: 0,
  });
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM results').get().n, 1);
});
