import { randomUUID } from 'node:crypto';
import { completedGameRanges } from '../public/game-progress.js';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

// Runs inside the server transaction. One aggregate version guards all of a player's entries.
export function gameResultService(db, parsePoints) {
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function check(session, playerId, version) {
    if (typeof playerId !== 'string' || !playerId) fail(400, '請選擇玩家。');
    if (
      !get(
        'SELECT 1 FROM participation WHERE session_id=? AND player_id=? AND left_at IS NULL',
        session.id,
        playerId,
      )
    )
      fail(400, '請先加入牌局。');
    const old = get(
      'SELECT version FROM results WHERE session_id=? AND player_id=?',
      session.id,
      playerId,
    );
    if (version !== (old?.version || 0)) fail(409, '成績已被更新，請重新整理後再試。');
  }
  function sync(sessionId, playerId) {
    const entries = db
      .prepare(
        'SELECT * FROM game_results WHERE session_id=? AND player_id=? AND deleted=0 ORDER BY start_game,id',
      )
      .all(sessionId, playerId);
    if (!entries.length) {
      run(
        'UPDATE results SET deleted=1,version=version+1 WHERE session_id=? AND player_id=?',
        sessionId,
        playerId,
      );
      return;
    }
    const exactPoints = entries.reduce((sum, entry) => sum + BigInt(entry.points), 0n);
    if (exactPoints > 100000000000n || exactPoints < -100000000000n)
      fail(400, '累計點數超出範圍。');
    const points = Number(exactPoints);
    const rounds = entries.reduce(
      (sum, entry) => sum + (entry.participation_rounds ?? entry.end_game - entry.start_game + 1),
      0,
    );
    const note = entries
      .map((entry) => entry.note)
      .filter(Boolean)
      .join('\n')
      .slice(0, 500);
    run(
      'INSERT INTO results(session_id,player_id,points,rounds,note,version) VALUES (?,?,?,?,?,1) ON CONFLICT(session_id,player_id) DO UPDATE SET points=excluded.points,rounds=excluded.rounds,note=excluded.note,deleted=0,version=results.version+1',
      sessionId,
      playerId,
      points,
      rounds,
      note,
    );
  }
  function save(session, playerId, body) {
    check(session, playerId, body.version);
    const { startGame, endGame } = body;
    if (
      !Number.isSafeInteger(startGame) ||
      !Number.isSafeInteger(endGame) ||
      startGame < 1 ||
      endGame < startGame ||
      endGame > 1000000
    )
      fail(400, '請輸入有效的起始將與結束將。');
    if (session.total_rounds !== null && endGame > session.total_rounds)
      fail(400, '結束將不能超過總將數。');
    if (body.entryId !== undefined && (typeof body.entryId !== 'string' || !body.entryId))
      fail(400, '分段紀錄編號無效。');
    const entryId = body.entryId || randomUUID();
    const original = body.entryId
      ? get(
          'SELECT start_game,end_game FROM game_results WHERE id=? AND session_id=? AND player_id=? AND deleted=0',
          entryId,
          session.id,
          playerId,
        )
      : null;
    if (body.entryId && !original) fail(404, '找不到這筆分段成績。');
    if (
      get(
        'SELECT 1 FROM game_results WHERE session_id=? AND player_id=? AND deleted=0 AND id<>? AND start_game<=? AND end_game>=?',
        session.id,
        playerId,
        entryId,
        endGame,
        startGame,
      )
    )
      fail(400, '這些將數已有成績，請編輯原紀錄，避免重複計算。');
    const completed = completedGameRanges(
      db
        .prepare(
          'SELECT g.player_id,g.start_game,g.end_game FROM game_results g JOIN participation p ON p.session_id=g.session_id AND p.player_id=g.player_id WHERE g.session_id=? AND g.player_id<>? AND g.deleted=0 AND p.left_at IS NULL AND g.start_game<=? AND g.end_game>=?',
        )
        .all(session.id, playerId, endGame, startGame),
    );
    for (const [start, end] of completed) {
      const first = Math.max(start, startGame),
        last = Math.min(end, endGame);
      if (!original || first < original.start_game || last > original.end_game)
        fail(409, `第 ${first} 將已有四位玩家填寫，已完成，不能再新增玩家成績。請重新整理。`);
    }
    const points = parsePoints(body.points);
    const note = body.note ?? '';
    if (typeof note !== 'string' || note.length > 500) fail(400, '心得最多 500 字。');
    run(
      'INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,note) VALUES (?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET participation_rounds=CASE WHEN game_results.start_game=excluded.start_game AND game_results.end_game=excluded.end_game THEN game_results.participation_rounds ELSE NULL END,start_game=excluded.start_game,end_game=excluded.end_game,points=excluded.points,note=excluded.note',
      entryId,
      session.id,
      playerId,
      startGame,
      endGame,
      points,
      note.trim(),
    );
    sync(session.id, playerId);
  }
  function remove(session, playerId, body, all = false) {
    check(session, playerId, body.version);
    if (!all && (typeof body.entryId !== 'string' || !body.entryId)) fail(400, '請選擇分段紀錄。');
    if (
      !all &&
      !get(
        'SELECT 1 FROM game_results WHERE id=? AND session_id=? AND player_id=? AND deleted=0',
        body.entryId,
        session.id,
        playerId,
      )
    )
      fail(404, '找不到這筆分段成績。');
    run(
      `UPDATE game_results SET deleted=1 WHERE session_id=? AND player_id=? AND deleted=0${all ? '' : ' AND id=?'}`,
      session.id,
      playerId,
      ...(all ? [] : [body.entryId]),
    );
    sync(session.id, playerId);
  }
  return { save, remove };
}
