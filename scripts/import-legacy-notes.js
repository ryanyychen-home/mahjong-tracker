import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const aliases = { Uu: 'UU', brian: 'Brian' };
export function legacyNotesPlan(csv, notes) {
  // A fifth CSV column may contain an earlier, incorrectly encoded copy of notes.
  // Only the four original financial columns are used; approved UTF-8 notes are separate.
  const rows = csv.trim().split(/\r?\n/);
  if (
    rows.shift().split(',').slice(0, 4).join(',') !== 'date,winner,loser,usd' ||
    rows.length !== 78 ||
    notes.length !== 78
  )
    throw new Error('Expected the 78 original ledger rows and 78 approved note cells.');
  const sessions = new Map();
  for (const [index, row] of rows.entries()) {
    const [date, winner, loser, usd] = row.split(',');
    const match = /^(\d+)-(Sep|Oct|Nov|Dec)$/.exec(date);
    if (!match || !/^\d+(\.\d{1,2})?$/.test(usd) || typeof notes[index] !== 'string')
      throw new Error('Invalid source row.');
    const fullDate = `2026-${{ Sep: '09', Oct: '10', Nov: '11', Dec: '12' }[match[2]]}-${match[1].padStart(2, '0')}`;
    if (!sessions.has(fullDate)) sessions.set(fullDate, new Map());
    const players = sessions.get(fullDate);
    const [whole, fraction = ''] = usd.split('.');
    const points = (Number(whole) * 100 + Number(fraction.padEnd(2, '0'))) * 4;
    for (const [rawName, delta] of [
      [winner, points],
      [loser, -points],
    ]) {
      const name = aliases[rawName] || rawName;
      if (!players.has(name)) players.set(name, { name, points: 0, notes: [] });
      players.get(name).points += delta;
    }
    if (notes[index]) players.get(aliases[loser] || loser).notes.push(notes[index]);
  }
  if (sessions.size !== 25) throw new Error('Expected 25 historical sessions.');
  return [...sessions].map(([date, players]) => ({
    id: `legacy-${date}`,
    date,
    players: [...players.values()].map((p) => ({ ...p, note: p.notes.join('\n') })),
  }));
}

export function importLegacyNotes(db, plan, { apply = false, expectedFingerprint } = {}) {
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; BEGIN IMMEDIATE;');
  try {
    const financialState = () =>
      JSON.stringify({
        results: db
          .prepare(
            'SELECT session_id,player_id,points,rounds,deleted FROM results ORDER BY session_id,player_id',
          )
          .all(),
        payments: db.prepare('SELECT * FROM payments ORDER BY id').all(),
        sessions: db
          .prepare(
            'SELECT id,date,title,total_rounds,finalized,status,base_units,tai_units,multiplier_units,deleted_at,start_time,recording_mode FROM sessions ORDER BY id',
          )
          .all(),
        participation: db
          .prepare('SELECT * FROM participation ORDER BY session_id,player_id')
          .all(),
        gameResults: db
          .prepare('SELECT * FROM game_results ORDER BY id')
          .all()
          .map(({ note, ...financial }) => financial),
      });
    const beforeFinancial = financialState();
    const updates = [],
      snapshot = [];
    for (const session of plan) {
      const s = db
        .prepare('SELECT * FROM sessions WHERE id=? AND deleted_at IS NULL')
        .get(session.id);
      if (!s) throw new Error(`Session missing: ${session.date}`);
      const records = db
        .prepare(
          'SELECT r.*,p.name FROM results r JOIN players p ON p.id=r.player_id JOIN participation t ON t.session_id=r.session_id AND t.player_id=r.player_id WHERE r.session_id=? AND r.deleted=0 AND t.left_at IS NULL ORDER BY p.name,p.id',
        )
        .all(session.id);
      if (records.length !== session.players.length)
        throw new Error(`Participation changed on ${session.date}`);
      snapshot.push({ session: s, records });
      for (const player of session.players) {
        const r = records.find((r) => r.name === player.name);
        if (!r || r.points !== player.points)
          throw new Error(`Scores differ: ${session.date} ${player.name}`);
        const entries =
          s.recording_mode === 'ranges'
            ? db
                .prepare(
                  'SELECT * FROM game_results WHERE session_id=? AND player_id=? AND deleted=0',
                )
                .all(s.id, r.player_id)
            : [];
        if (
          s.recording_mode === 'ranges' &&
          (entries.length !== 1 ||
            entries[0].participation_rounds !== r.rounds ||
            entries[0].points !== r.points)
        )
          throw new Error(`Historical report changed: ${session.date} ${player.name}`);
        snapshot.push({ entries });
        if (!player.note) continue;
        if (player.note.length > 500) throw new Error('Combined note exceeds 500 characters.');
        if (r.note === player.note) continue;
        if (r.note)
          throw new Error(`Existing note would be overwritten: ${session.date} ${player.name}`);
        updates.push({
          sessionId: session.id,
          playerId: r.player_id,
          date: session.date,
          currentDate: s.date,
          name: player.name,
          note: player.note,
          entryId: entries[0]?.id,
        });
      }
    }
    const fingerprint = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    if (apply && fingerprint !== expectedFingerprint)
      throw new Error('Historical records changed since preview; review again.');
    if (apply)
      for (const row of updates) {
        db.prepare(
          'UPDATE results SET note=?,version=version+1 WHERE session_id=? AND player_id=?',
        ).run(row.note, row.sessionId, row.playerId);
        if (row.entryId)
          db.prepare('UPDATE game_results SET note=? WHERE id=?').run(row.note, row.entryId);
      }
    if (financialState() !== beforeFinancial)
      throw new Error('Financial data changed; aborting notes import.');
    db.exec(apply ? 'COMMIT' : 'ROLLBACK');
    return {
      applied: apply,
      financialDataUnchanged: true,
      fingerprint,
      updatedPlayerNotes: updates.length,
      sourceNotes: plan.reduce(
        (n, s) => n + s.players.reduce((sum, p) => sum + p.notes.length, 0),
        0,
      ),
      updates,
    };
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
      csv: { type: 'string' },
      notes: { type: 'string' },
      'data-base64': { type: 'string' },
      'expect-fingerprint': { type: 'string' },
      apply: { type: 'boolean', default: false },
    },
  });
  const data = values['data-base64']
    ? JSON.parse(Buffer.from(values['data-base64'], 'base64').toString('utf8'))
    : {
        csv: readFileSync(values.csv, 'utf8'),
        notes: JSON.parse(readFileSync(values.notes, 'utf8')),
      };
  const db = new DatabaseSync(values.db, { readOnly: !values.apply });
  try {
    console.log(
      JSON.stringify(
        importLegacyNotes(db, legacyNotesPlan(data.csv, data.notes), {
          apply: values.apply,
          expectedFingerprint: values['expect-fingerprint'],
        }),
        null,
        2,
      ),
    );
  } finally {
    db.close();
  }
}
