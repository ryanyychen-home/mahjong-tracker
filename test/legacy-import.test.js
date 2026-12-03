import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/server.js';
import { legacyPlan, importLegacy } from '../scripts/import-legacy-2026.js';

const csv = readFileSync('imports/legacy-2026.csv', 'utf8');
const expectedCents = {
  UU: 875,
  James: -200,
  Pei: 8825,
  Matt: 250,
  Brian: 100,
  Jess: -1600,
  Justin: -7225,
  Grace: -275,
  Alx: -1000,
  Jeremy: 3950,
  'Grace Y': 1000,
  Ivy: -2600,
  Jason: -1675,
  Claire: -575,
  LDD: 150,
};

test('confirmed historical import preserves profiles, exact totals, zero entries and participation; reruns are safe', (t) => {
  const { db } = createApp({ dbPath: ':memory:', password: 'legacy-import-test-password' });
  t.after(() => db.close());
  for (const name of ['UU', 'Pei']) {
    db.prepare('INSERT INTO players(id,name,zelle,name_key) VALUES (?,?,?,?)').run(
      name,
      name,
      `${name}@example.com`,
      name.toLowerCase(),
    );
  }
  const plan = legacyPlan(csv);
  assert.equal(plan.length, 25);
  assert.equal(
    plan.reduce((sum, session) => sum + session.players.length, 0),
    100,
  );
  importLegacy(db, plan);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players').get().n, 2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
  const result = importLegacy(db, plan, true);
  assert.equal(result.createdPlayers.length, 13);
  assert.equal(result.importedSessions, 25);
  assert.deepEqual(result.reusedPlayers.sort(), ['Pei', 'UU']);
  assert.equal(db.prepare("SELECT zelle FROM players WHERE id='UU'").get().zelle, 'UU@example.com');
  assert.equal(
    db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE status='settled' AND finalized=1").get().n,
    25,
  );
  assert.equal(db.prepare('SELECT SUM(rounds) AS n FROM results').get().n, 195);
  const actual = Object.fromEntries(
    db
      .prepare(
        'SELECT p.name, SUM(r.points) AS points FROM players p JOIN results r ON r.player_id=p.id GROUP BY p.id',
      )
      .all()
      .map((row) => [row.name, row.points / 4]),
  );
  assert.deepEqual(actual, expectedCents);
  for (const session of plan) {
    assert.equal(
      db.prepare('SELECT SUM(points) AS n FROM results WHERE session_id=?').get(session.id).n,
      0,
    );
  }
  assert.equal(
    db
      .prepare(
        "SELECT r.points FROM results r JOIN players p ON p.id=r.player_id WHERE r.session_id='legacy-2026-10-21' AND p.name='Jess'",
      )
      .get().points,
    0,
  );
  assert.equal(
    db.prepare("SELECT SUM(rounds) AS n FROM results WHERE session_id='legacy-2026-10-22'").get().n,
    3,
  );
  const rotating = Object.fromEntries(
    db
      .prepare(
        "SELECT p.name,r.rounds FROM results r JOIN players p ON p.id=r.player_id WHERE r.session_id='legacy-2026-10-25'",
      )
      .all()
      .map((row) => [row.name, row.rounds]),
  );
  assert.deepEqual(rotating, { Pei: 2, UU: 2, Matt: 1, Grace: 1, Alx: 2 });
  const again = importLegacy(db, plan, true);
  assert.equal(again.importedSessions, 0);
  assert.equal(again.skippedSessions, 25);
  assert.equal(again.createdPlayers.length, 0);
  const changed = structuredClone(plan);
  changed[0].players[0].points++;
  assert.throws(() => importLegacy(db, changed, true), /refusing to overwrite/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM results').get().n, 100);
});

test('conflicting existing session aborts the entire import, including new profiles', (t) => {
  const { db } = createApp({ dbPath: ':memory:', password: 'legacy-conflict-test-password' });
  t.after(() => db.close());
  db.prepare('INSERT INTO sessions(id,date) VALUES (?,?)').run('existing', '2026-09-08');
  assert.throws(() => importLegacy(db, legacyPlan(csv), true), /Another session already exists/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM players').get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 1);
});
