export const ROUNDS_PER_GAME = 4;
export const TABLE_ROUNDS_PER_GAME = 16;

// Legacy participation_rounds stores attended whole games within a combined report.
export const entryGames = (entry) =>
  entry.participation_rounds ?? entry.end_game - entry.start_game + 1;
export const entryPlayedRounds = (entry) => entryGames(entry) * (entry.rounds_played ?? 4);
export const entryEquivalentGames = (entry) => entryPlayedRounds(entry) / ROUNDS_PER_GAME;

// Quarter-games are exactly representable; use integer circles for precise ranking ratios.
export const gameWeight = (games) => BigInt(games * ROUNDS_PER_GAME);
