import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';
import { convertGameRanges } from '../scripts/convert-game-ranges.js';

test('explicit range conversion preserves totals and notes, invalidates stale edits, and aborts on conflicts', (t) => {
  const { db } = createApp({ dbPath: ':memory:', password: 'conversion-test-password' });
  t.after(() => db.close());
  db.exec(
    "INSERT INTO players(id,name) VALUES('p','Player'); INSERT INTO sessions(id,date,title,total_rounds) VALUES('s','2026-12-03','Test',2); INSERT INTO participation(session_id,player_id) VALUES('s','p'); INSERT INTO results(session_id,player_id,points,rounds,note) VALUES('s','p',0,1,'Keep this note');",
  );
  const initial = db.prepare('SELECT * FROM sessions WHERE id=?').get('s');
  const options = {
    sessionId: 's',
    startGame: 1,
    expectedVersion: initial.version,
    expectedRevision: initial.revision,
  };
  assert.throws(() => convertGameRanges(db, { ...options, expectedRevision: -1 }), /changed/);
  assert.throws(() => convertGameRanges(db, { ...options, startGame: 3 }), /exceeds/);
  const dry = convertGameRanges(db, options);
  assert.equal(dry.entries[0].endGame, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM game_results').get().n, 0);
  convertGameRanges(db, { ...options, apply: true });
  const result = db.prepare('SELECT * FROM results').get();
  const entry = db.prepare('SELECT * FROM game_results').get();
  assert.equal(result.points, 0);
  assert.equal(result.rounds, 1);
  assert.equal(result.note, 'Keep this note');
  assert.equal(result.version, 2);
  assert.equal(entry.points, 0);
  assert.equal(entry.note, result.note);
  assert.equal(entry.start_game, 1);
  assert.equal(entry.end_game, 1);
  assert.equal(db.prepare('SELECT recording_mode FROM sessions').get().recording_mode, 'ranges');
  assert.throws(() => convertGameRanges(db, { ...options, apply: true }), /already/);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM game_results').get().n, 1);
});
