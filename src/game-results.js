import { randomUUID } from 'node:crypto';
import { gameParticipationRanges } from '../public/game-progress.js';
import { entryEquivalentGames, TABLE_ROUNDS_PER_GAME } from '../public/game-participation.js';
import { sqliteQueries } from './sqlite-queries.js';

const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};

// Runs inside the server transaction. One aggregate version guards all of a player's entries.
export function gameResultService(db, parsePoints, onSqliteError) {
  const { get, all, run } = sqliteQueries(db, onSqliteError);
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
    const entries = all(
      'SELECT * FROM game_results WHERE session_id=? AND player_id=? AND deleted=0 ORDER BY start_game,id',
      sessionId,
      playerId,
    );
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
    const rounds = entries.reduce((sum, entry) => sum + entryEquivalentGames(entry), 0);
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
    if (endGame > session.total_rounds) fail(400, '結束將不能超過總將數。');
    if (body.entryId !== undefined && (typeof body.entryId !== 'string' || !body.entryId))
      fail(400, '分段紀錄編號無效。');
    const entryId = body.entryId || randomUUID();
    const original = body.entryId
      ? get(
          'SELECT start_game,end_game,rounds_played FROM game_results WHERE id=? AND session_id=? AND player_id=? AND deleted=0',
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
    const roundsPlayed =
      body.roundsPlayed === undefined ? (original?.rounds_played ?? 4) : body.roundsPlayed;
    if (!Number.isSafeInteger(roundsPlayed) || roundsPlayed < 1 || roundsPlayed > 4)
      fail(400, '參與圈數必須為 1 至 4 圈。');
    if (startGame !== endGame && roundsPlayed !== 4)
      fail(400, '未滿 4 圈的成績請單獨記錄一將；多將合併紀錄須每將參與 4 圈。');
    const participation = gameParticipationRanges(
      all(
        'SELECT g.player_id,g.start_game,g.end_game,g.rounds_played FROM game_results g JOIN participation p ON p.session_id=g.session_id AND p.player_id=g.player_id WHERE g.session_id=? AND g.id<>? AND g.deleted=0 AND p.left_at IS NULL AND g.start_game<=? AND g.end_game>=?',
        session.id,
        entryId,
        endGame,
        startGame,
      ),
    );
    for (const range of participation) {
      if (range.rounds + roundsPlayed <= TABLE_ROUNDS_PER_GAME) continue;
      let game = Math.max(startGame, range.start_game);
      // Historical whole-session reports may overlap despite rotating attendance.
      // Corrections may retain/reduce that recorded footprint, but never extend it.
      if (original && roundsPlayed <= original.rounds_played && game >= original.start_game) {
        if (Math.min(endGame, range.end_game) <= original.end_game) continue;
        game = Math.max(game, original.end_game + 1);
      }
      if (range.rounds >= TABLE_ROUNDS_PER_GAME)
        fail(409, `第 ${game} 將已填滿 16 圈，已完成，不能再新增玩家成績。請重新整理。`);
      fail(
        400,
        `第 ${game} 將僅剩 ${TABLE_ROUNDS_PER_GAME - range.rounds} 圈可填寫，請調整參與圈數。`,
      );
    }
    const points = parsePoints(body.points);
    const note = body.note ?? '';
    if (typeof note !== 'string' || note.length > 500) fail(400, '心得最多 500 字。');
    run(
      'INSERT INTO game_results(id,session_id,player_id,start_game,end_game,points,note,rounds_played) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET participation_rounds=CASE WHEN game_results.start_game=excluded.start_game AND game_results.end_game=excluded.end_game THEN game_results.participation_rounds ELSE NULL END,start_game=excluded.start_game,end_game=excluded.end_game,points=excluded.points,note=excluded.note,rounds_played=excluded.rounds_played',
      entryId,
      session.id,
      playerId,
      startGame,
      endGame,
      points,
      note.trim(),
      roundsPlayed,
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
