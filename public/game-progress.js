const ROUNDS_PER_GAME = 4;
export const TABLE_ROUNDS_PER_GAME = 16;

// Legacy participation_rounds stores attended whole games within a combined report.
export const entryGames = (entry) =>
  entry.participation_rounds ?? entry.end_game - entry.start_game + 1;
const entryPlayedRounds = (entry) => entryGames(entry) * (entry.rounds_played ?? 4);
export const entryEquivalentGames = (entry) => entryPlayedRounds(entry) / ROUNDS_PER_GAME;

// Quarter-games are exactly representable; use integer circles for precise ranking ratios.
export const gameWeight = (games) => BigInt(games * ROUNDS_PER_GAME);

export const gameRangeLabel = (entry) =>
  (entry.start_game === entry.end_game
    ? `第 ${entry.start_game} 將`
    : `第 ${entry.start_game}–${entry.end_game} 將`) +
  ((entry.rounds_played ?? 4) < 4 ? ` · ${entry.rounds_played} 圈` : '');

// Sweep intervals rather than expanding potentially million-game reports.
// Duplicate/overlapping reports from one player contribute only their maximum weight.
export function gameParticipationRanges(entries) {
  const players = new Map();
  const change = (changes, game, amount) => changes.set(game, (changes.get(game) || 0) + amount);
  for (const entry of entries) {
    if (!players.has(entry.player_id)) players.set(entry.player_id, new Map());
    const events = players.get(entry.player_id);
    const weight = entry.rounds_played ?? 4;
    for (const [game, amount] of [
      [entry.start_game, 1],
      [entry.end_game + 1, -1],
    ]) {
      if (!events.has(game)) events.set(game, new Map());
      change(events.get(game), weight, amount);
    }
  }
  const changes = new Map();
  for (const events of players.values()) {
    const active = new Map();
    let previous = 0;
    for (const [game, weights] of [...events].sort((a, b) => a[0] - b[0])) {
      for (const [weight, amount] of weights) change(active, weight, amount);
      const next = Math.max(
        0,
        ...[...active].filter(([, count]) => count > 0).map(([weight]) => weight),
      );
      change(changes, game, next - previous);
      previous = next;
    }
  }
  const ranges = [];
  let rounds = 0,
    start;
  for (const [game, amount] of [...changes].sort((a, b) => a[0] - b[0])) {
    if (!amount) continue;
    if (rounds > 0 && start < game) ranges.push({ start_game: start, end_game: game - 1, rounds });
    rounds += amount;
    start = game;
  }
  return ranges;
}

export function completedGameRanges(entries) {
  const completed = [];
  for (const range of gameParticipationRanges(entries)) {
    if (range.rounds < TABLE_ROUNDS_PER_GAME) continue;
    const previous = completed.at(-1);
    if (previous && previous[1] + 1 === range.start_game) previous[1] = range.end_game;
    else completed.push([range.start_game, range.end_game]);
  }
  return completed;
}

export function sessionCompletedGames(session) {
  return completedGameRanges(
    (session.participants || []).flatMap((p) =>
      (p.entries || []).map((entry) => ({ ...entry, player_id: p.id })),
    ),
  );
}

export function sessionIncompleteGames(session, totalGames = session.total_rounds) {
  if (session.recording_mode !== 'ranges') return [];
  const missing = [];
  let next = 1;
  for (const [start, end] of sessionCompletedGames(session)) {
    if (start > totalGames) break;
    if (start > next) missing.push([next, start - 1]);
    next = Math.max(next, end + 1);
    if (next > totalGames) break;
  }
  if (next <= totalGames) missing.push([next, totalGames]);
  return missing;
}

// A combined score cannot be split between games. Check whole connected report
// ranges only after every game in that range has all 16 circles reported.
export function gameBalanceWarnings(session) {
  if (session.recording_mode !== 'ranges') return [];
  const completed = sessionCompletedGames(session);
  const entries = (session.participants || [])
    .flatMap((p) => p.entries || [])
    .toSorted((a, b) => a.start_game - b.start_game || a.end_game - b.end_game);
  const groups = [];
  for (const entry of entries) {
    const previous = groups.at(-1);
    if (previous && entry.start_game <= previous.end_game) {
      previous.end_game = Math.max(previous.end_game, entry.end_game);
      previous.points += BigInt(entry.points);
    } else
      groups.push({
        start_game: entry.start_game,
        end_game: entry.end_game,
        points: BigInt(entry.points),
      });
  }
  return groups.filter(
    (group) =>
      group.points !== 0n &&
      completed.some(([start, end]) => start <= group.start_game && end >= group.end_game),
  );
}
