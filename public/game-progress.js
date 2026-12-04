// Count distinct players over intervals, without expanding long combined reports.
export function completedGameRanges(entries) {
  const players = new Map();
  for (const entry of entries) {
    if (!players.has(entry.player_id)) players.set(entry.player_id, []);
    players.get(entry.player_id).push([entry.start_game, entry.end_game]);
  }
  const changes = new Map();
  const change = (game, amount) => changes.set(game, (changes.get(game) || 0) + amount);
  for (const ranges of players.values()) {
    const merged = [];
    for (const range of ranges.sort((a, b) => a[0] - b[0])) {
      const previous = merged.at(-1);
      if (previous && range[0] <= previous[1] + 1) previous[1] = Math.max(previous[1], range[1]);
      else merged.push([...range]);
    }
    for (const [start, end] of merged) {
      change(start, 1);
      change(end + 1, -1);
    }
  }
  const completed = [];
  let count = 0,
    start;
  for (const [game, amount] of [...changes].sort((a, b) => a[0] - b[0])) {
    const next = count + amount;
    if (count < 4 && next >= 4) start = game;
    if (count >= 4 && next < 4) completed.push([start, game - 1]);
    count = next;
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

// A combined score cannot be split between games. Check whole connected report
// ranges only after every game in that range has four reporters.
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
