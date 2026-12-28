import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, parsePoints } from '../src/server.js';
import { gameResultService } from '../src/game-results.js';
import { entryEquivalentGames } from '../public/game-progress.js';

test('all old sessions become whole-session reports without changing money, notes, status or rotating attendance', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mahjong-unified-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'old.sqlite');
  const old = new DatabaseSync(path);
  old.exec('PRAGMA foreign_keys=ON; CREATE TABLE migrations(name TEXT PRIMARY KEY)');
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(folder)
    .filter((f) => /^00\d.*\.sql$/.test(f))
    .sort()) {
    old.exec(readFileSync(new URL(file, folder), 'utf8'));
    old.prepare('INSERT INTO migrations VALUES (?)').run(file.slice(0, -4));
  }
  old.exec(`
    INSERT INTO players(id,name) VALUES ('p','輪替玩家'),('q','全場玩家');
    INSERT INTO sessions(id,date,title,total_rounds,status,version) VALUES ('old','2026-10-25','保留歷史',2,'settled',5),('empty','2026-12-05','未來好友局',NULL,'active',0);
    INSERT INTO sessions(id,date,title,total_rounds,status,version,recording_mode) VALUES ('new','2026-12-04','已用新制',NULL,'active',2,'ranges');
    INSERT INTO participation(session_id,player_id) VALUES ('old','p'),('old','q'),('new','p');
    INSERT INTO results(session_id,player_id,points,rounds,note,version) VALUES ('old','p',1400,1,'只打一將🀄',3),('old','q',-1400,2,'兩將合計',2),('new','p',0,1,'原本的新制',1);
    INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,note) VALUES ('keep','new','p',3,3,0,'原本的新制');
  `);
  const financial = (db) =>
    JSON.stringify(
      db
        .prepare(
          'SELECT session_id,player_id,points,rounds,note,deleted FROM results ORDER BY session_id,player_id',
        )
        .all(),
    );
  const before = financial(old);
  old.close();
  let app = createApp({ dbPath: path, password: 'unified-test-password' });
  const db = app.db;
  assert.equal(financial(db), before);
  assert.equal(
    db.prepare("SELECT COUNT(*) n FROM sessions WHERE recording_mode<>'ranges'").get().n,
    0,
  );
  assert.equal(db.prepare("SELECT status FROM sessions WHERE id='old'").get().status, 'settled');
  assert.equal(db.prepare("SELECT version FROM sessions WHERE id='new'").get().version, 2);
  const counts = db.prepare('SELECT id,total_rounds FROM sessions ORDER BY id').all();
  assert.deepEqual(
    counts.map((s) => [s.id, s.total_rounds]),
    [
      ['empty', 1],
      ['new', 3],
      ['old', 2],
    ],
  );
  const updateCount = db.prepare("UPDATE sessions SET total_rounds=? WHERE id='new'");
  for (const value of [null, 0, -1, 1.5, 'bad']) {
    assert.throws(() => updateCount.run(value), /constraint failed/i);
  }
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  const entry = db
    .prepare("SELECT * FROM game_results WHERE session_id='old' AND player_id='p'")
    .get();
  assert.equal(entry.start_game, 1);
  assert.equal(entry.end_game, 2);
  assert.equal(entryEquivalentGames(entry), 1);
  assert.equal(entry.points, 1400);
  assert.equal(entry.note, '只打一將🀄');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM game_results').get().n, 3);
  db.exec("UPDATE sessions SET status='active' WHERE id='old'; BEGIN IMMEDIATE");
  gameResultService(db, parsePoints).save(
    db.prepare("SELECT * FROM sessions WHERE id='old'").get(),
    'p',
    {
      startGame: 1,
      endGame: 2,
      entryId: entry.id,
      points: '14',
      note: '更正心得',
      version: 4,
    },
  );
  db.exec('COMMIT');
  assert.equal(
    db.prepare("SELECT rounds FROM results WHERE session_id='old' AND player_id='p'").get().rounds,
    1,
  );
  assert.equal(
    db.prepare("SELECT note FROM results WHERE session_id='old' AND player_id='p'").get().note,
    '更正心得',
  );
  app.db.close();
  app = createApp({ dbPath: path, password: 'unified-test-password' });
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM game_results').get().n, 3);
  app.db.close();
});
