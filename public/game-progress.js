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
