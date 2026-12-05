import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';

// Resolve from the application directory, including when run through kubectl stdin.
const { playerNameKey } = await import(pathToFileURL(resolve('public/player-name.js')));
const months = { Sep: '09', Oct: '10', Nov: '11', Dec: '12' };
const aliases = { Uu: 'UU', brian: 'Brian' };

export function legacyPlan(csv) {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.shift() !== 'date,winner,loser,usd') throw new Error('Unexpected import header');
  const sessions = new Map();
  for (const line of lines) {
    const [dayMonth, winner, loser, usd, extra] = line.split(',');
    const match = /^(\d{1,2})-(Sep|Oct|Nov|Dec)$/.exec(dayMonth);
    if (!match || extra !== undefined || !/^\d+(\.\d{1,2})?$/.test(usd)) {
      throw new Error(`Invalid source row: ${line}`);
    }
    const date = `2026-${months[match[2]]}-${match[1].padStart(2, '0')}`;
    if (new Date(date).toISOString().slice(0, 10) !== date) throw new Error('Invalid date');
    const [whole, fraction = ''] = usd.split('.');
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    // At $0.25 per point, each USD cent is four integer hundredths of a point.
    const points = cents * 4;
    if (!Number.isSafeInteger(points)) throw new Error('Amount exceeds exact integer range');
    if (!sessions.has(date)) sessions.set(date, new Map());
    const players = sessions.get(date);
    for (const [rawName, delta] of [
      [winner, points],
      [loser, -points],
    ]) {
      const name = aliases[rawName] || rawName;
      if (!name) throw new Error('Missing player name');
      players.set(name, (players.get(name) || 0) + delta);
    }
  }
  if (lines.length !== 78 || sessions.size !== 25)
    throw new Error('Unexpected source record count');
  return [...sessions].map(([date, players]) => {
    const totalRounds = date === '2026-10-22' ? 1 : 2;
    const expectedPlayers = date === '2026-10-22' ? 3 : date === '2026-10-25' ? 5 : 4;
    if (players.size !== expectedPlayers) throw new Error(`Unexpected players on ${date}`);
    if ([...players.values()].reduce((sum, points) => sum + points, 0) !== 0) {
      throw new Error(`Unbalanced session: ${date}`);
    }
    return {
      id: `legacy-${date}`,
      date,
      totalRounds,
      players: [...players].map(([name, points]) => ({
        name,
        points,
        rounds: date === '2026-10-25' && ['Matt', 'Grace'].includes(name) ? 1 : totalRounds,
      })),
    };
  });
}

export function importLegacy(db, plan, apply = false) {
  const summary = {
    createdPlayers: [],
    reusedPlayers: [],
    importedSessions: 0,
    skippedSessions: 0,
    sessions: plan,
  };
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE');
  try {
    const players = new Map();
    const existing = db.prepare('SELECT id,name,zelle FROM players').all();
    for (const name of new Set(plan.flatMap((session) => session.players.map((p) => p.name)))) {
      const key = playerNameKey(name);
      const matches = existing.filter((player) => playerNameKey(player.name) === key);
      if (matches.length > 1) throw new Error(`Ambiguous existing profile: ${name}`);
      if (matches.length) {
        players.set(name, matches[0].id);
        summary.reusedPlayers.push(name);
      } else {
        const id = randomUUID();
        db.prepare('INSERT INTO players(id,name,zelle,name_key) VALUES (?,?,?,?)').run(
          id,
          name,
          '',
          key,
        );
        players.set(name, id);
        summary.createdPlayers.push(name);
      }
    }
    for (const session of plan) {
      const existingSession = db.prepare('SELECT * FROM sessions WHERE id=?').get(session.id);
      if (existingSession) {
        const results = db
          .prepare('SELECT player_id,points,rounds,deleted FROM results WHERE session_id=?')
          .all(session.id);
        const count = db
          .prepare('SELECT COUNT(*) AS n FROM participation WHERE session_id=?')
          .get(session.id).n;
        if (
          existingSession.date !== session.date ||
          existingSession.status !== 'settled' ||
          existingSession.deleted_at ||
          existingSession.total_rounds !== session.totalRounds ||
          existingSession.finalized !== 1 ||
          existingSession.base_units !== 300 ||
          existingSession.tai_units !== 100 ||
          existingSession.multiplier_units !== 2500 ||
          results.length !== session.players.length ||
          count !== session.players.length ||
          session.players.some(
            (p) =>
              !results.some(
                (r) =>
                  r.player_id === players.get(p.name) &&
                  r.points === p.points &&
                  r.rounds === p.rounds &&
                  r.deleted === 0,
              ),
          )
        ) {
          throw new Error(`Existing import differs; refusing to overwrite ${session.date}`);
        }
        summary.skippedSessions++;
        continue;
      }
      if (
        db.prepare('SELECT 1 FROM sessions WHERE date=? AND deleted_at IS NULL').get(session.date)
      ) {
        throw new Error(
          `Another session already exists on ${session.date}; review before importing`,
        );
      }
      db.prepare(
        `INSERT INTO sessions(id,date,title,total_rounds,finalized,status,version,base_units,tai_units,multiplier_units,recording_mode)
        VALUES (?,?,?, ?,1,'settled',1,300,100,2500,'ranges')`,
      ).run(session.id, session.date, '歷史紀錄匯入', session.totalRounds);
      for (const player of session.players) {
        const playerId = players.get(player.name);
        db.prepare('INSERT INTO participation(session_id,player_id) VALUES (?,?)').run(
          session.id,
          playerId,
        );
        db.prepare('INSERT INTO results(session_id,player_id,points,rounds) VALUES (?,?,?,?)').run(
          session.id,
          playerId,
          player.points,
          player.rounds,
        );
        db.prepare(
          'INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,participation_rounds) VALUES (?,?,?,1,?,?,?)',
        ).run(
          `whole-session-${session.id}-${playerId}`,
          session.id,
          playerId,
          session.totalRounds,
          player.points,
          player.rounds,
        );
      }
      summary.importedSessions++;
    }
    if (db.prepare('PRAGMA foreign_key_check').all().length)
      throw new Error('Foreign key check failed');
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
      throw new Error('Integrity check failed');
    db.exec(apply ? 'COMMIT' : 'ROLLBACK');
    return summary;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

if (process.argv.includes('--apply') || process.argv.includes('--dry-run')) {
  const csv = process.env.LEGACY_IMPORT_DATA
    ? Buffer.from(process.env.LEGACY_IMPORT_DATA, 'base64').toString('utf8')
    : readFileSync('imports/legacy-2026.csv', 'utf8');
  const db = new DatabaseSync(process.env.DB_PATH || 'data/mahjong.sqlite');
  try {
    console.log(
      JSON.stringify(importLegacy(db, legacyPlan(csv), process.argv.includes('--apply')), null, 2),
    );
  } finally {
    db.close();
  }
}
