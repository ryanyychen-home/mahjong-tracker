import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createApp } from '../src/server.js';
import { legacyNotesPlan, importLegacyNotes } from '../scripts/import-legacy-notes.js';

test('historical notes belong to losers, preserve multiple lines and approved emoji, and never change scores', (t) => {
  const csv = readFileSync(new URL('../imports/legacy-2026.csv', import.meta.url), 'utf8');
  const notes = JSON.parse(
    readFileSync(new URL('../imports/legacy-2026-notes.json', import.meta.url), 'utf8'),
  );
  const plan = legacyNotesPlan(csv, notes);
  assert.equal(notes.filter(Boolean).length, 73);
  assert.equal(
    plan.find((s) => s.date === '2026-10-15').players.find((p) => p.name === 'Justin').note,
    '這輩子再也不玩了🫪',
  );
  assert.equal(
    plan.find((s) => s.date === '2026-11-11').players.find((p) => p.name === 'Ivy').note,
    '回水上\n初來乍到\n原本好多😭😭',
  );
  assert.equal(
    plan.find((s) => s.date === '2026-10-06').players.find((p) => p.name === 'Pei').note,
    '',
  );
  const { db } = createApp({ dbPath: ':memory:', password: 'legacy-notes-test-password' });
  t.after(() => db.close());
  const people = new Map();
  for (const s of plan) {
    db.prepare(
      "INSERT INTO sessions(id,date,total_rounds,finalized,status) VALUES (?,?,2,1,'settled')",
    ).run(s.id, s.date);
    for (const p of s.players) {
      if (!people.has(p.name)) {
        const id = `p${people.size}`;
        people.set(p.name, id);
        db.prepare('INSERT INTO players(id,name) VALUES (?,?)').run(id, p.name);
      }
      const id = people.get(p.name);
      db.prepare('INSERT INTO participation(session_id,player_id) VALUES (?,?)').run(s.id, id);
      db.prepare('INSERT INTO results(session_id,player_id,points,rounds) VALUES (?,?,?,2)').run(
        s.id,
        id,
        p.points,
      );
    }
  }
  const financial = () =>
    db
      .prepare(
        'SELECT session_id,player_id,points,rounds,deleted FROM results ORDER BY session_id,player_id',
      )
      .all();
  const before = financial();
  const preview = importLegacyNotes(db, plan);
  assert.equal(preview.updatedPlayerNotes, 65);
  assert.equal(preview.sourceNotes, 73);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM results WHERE note<>''").get().n, 0);
  assert.throws(
    () => importLegacyNotes(db, plan, { apply: true, expectedFingerprint: 'stale' }),
    /changed/,
  );
  const first = plan[0];
  db.prepare('UPDATE results SET note=? WHERE session_id=? AND player_id=?').run(
    'Existing note',
    first.id,
    people.get('James'),
  );
  assert.throws(() => importLegacyNotes(db, plan), /overwritten/);
  db.prepare("UPDATE results SET note='' WHERE session_id=? AND player_id=?").run(
    first.id,
    people.get('James'),
  );
  const fresh = importLegacyNotes(db, plan);
  importLegacyNotes(db, plan, { apply: true, expectedFingerprint: fresh.fingerprint });
  assert.deepEqual(financial(), before);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM results WHERE note<>''").get().n, 65);
  assert.equal(importLegacyNotes(db, plan).updatedPlayerNotes, 0);
});
