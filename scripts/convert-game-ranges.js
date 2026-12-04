import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

// An explicit first game is required: historical participation cannot be inferred.
export function convertGameRanges(
  db,
  { sessionId, startGame, expectedVersion, expectedRevision, apply = false },
) {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
  try {
    const session = db
      .prepare('SELECT * FROM sessions WHERE id=? AND deleted_at IS NULL')
      .get(sessionId);
    if (!session || session.status !== 'active')
      throw new Error('Session must exist and be reopened before conversion.');
    if (session.recording_mode !== 'total')
      throw new Error('Session is already using game ranges.');
    if (session.version !== expectedVersion || session.revision !== expectedRevision)
      throw new Error('Session changed; review the latest results before converting.');
    if (!Number.isSafeInteger(startGame) || startGame < 1)
      throw new Error('An explicit first game is required.');
    if (db.prepare('SELECT 1 FROM game_results WHERE session_id=?').get(sessionId))
      throw new Error('Session already contains game-range records.');
    const results = db
      .prepare(
        'SELECT r.*,p.name FROM results r JOIN participation t ON t.session_id=r.session_id AND t.player_id=r.player_id JOIN players p ON p.id=r.player_id WHERE r.session_id=? AND r.deleted=0 AND t.left_at IS NULL ORDER BY p.name,p.id',
      )
      .all(sessionId);
    const entries = results.map((r) => {
      const endGame = startGame + r.rounds - 1;
      if (session.total_rounds !== null && endGame > session.total_rounds)
        throw new Error(`${r.name}: range exceeds the session total.`);
      return {
        playerId: r.player_id,
        name: r.name,
        startGame,
        endGame,
        points: r.points,
        rounds: r.rounds,
        note: r.note,
      };
    });
    if (apply) {
      for (const entry of entries) {
        db.prepare(
          'INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,note) VALUES (?,?,?,?,?,?,?)',
        ).run(
          randomUUID(),
          sessionId,
          entry.playerId,
          entry.startGame,
          entry.endGame,
          entry.points,
          entry.note,
        );
        db.prepare('UPDATE results SET version=version+1 WHERE session_id=? AND player_id=?').run(
          sessionId,
          entry.playerId,
        );
      }
      db.prepare(
        "UPDATE sessions SET recording_mode='ranges',version=version+1,revision=revision+1 WHERE id=?",
      ).run(sessionId);
    }
    db.exec(apply ? 'COMMIT' : 'ROLLBACK');
    return { applied: apply, sessionId, title: session.title, entries };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (
  process.argv[1] === '-' ||
  (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
) {
  const { values } = parseArgs({
    options: {
      db: { type: 'string' },
      session: { type: 'string' },
      'start-game': { type: 'string' },
      'expect-version': { type: 'string' },
      'expect-revision': { type: 'string' },
      apply: { type: 'boolean', default: false },
    },
  });
  if (!values.db || !existsSync(values.db) || !values.session)
    throw new Error('Specify an existing --db and --session.');
  const db = new DatabaseSync(values.db);
  try {
    const report = convertGameRanges(db, {
      sessionId: values.session,
      startGame: Number(values['start-game']),
      expectedVersion: Number(values['expect-version']),
      expectedRevision: Number(values['expect-revision']),
      apply: values.apply,
    });
    console.log(JSON.stringify(report, null, 2));
  } finally {
    db.close();
  }
}
