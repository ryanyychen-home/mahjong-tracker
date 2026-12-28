import { TABLE_ROUNDS_PER_GAME } from './game-participation.js';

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

export function sessionParticipationRanges(session) {
  return gameParticipationRanges(
    (session.participants || []).flatMap((p) =>
      (p.entries || []).map((entry) => ({ ...entry, player_id: p.id })),
    ),
  );
}

export function sessionCompletedGames(session) {
  return completedGameRanges(
    (session.participants || []).flatMap((p) =>
      (p.entries || []).map((entry) => ({ ...entry, player_id: p.id })),
    ),
  );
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
