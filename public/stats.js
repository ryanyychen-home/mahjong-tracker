import { moneyMicros } from './money.js';
export const settledSessions = (state) =>
  state.sessions.filter((s) => s.status === 'settled' && !s.deleted_at);
export function playerTotals(state, player) {
  const entries = settledSessions(state).flatMap((s) =>
    s.participants.filter((r) => r.id === player.id),
  );
  const money = settledSessions(state).reduce(
    (sum, s) =>
      sum +
      s.participants
        .filter((r) => r.id === player.id)
        .reduce((n, r) => n + moneyMicros(r.points, s.multiplier_units), 0n),
    0n,
  );
  return {
    ...player,
    points: entries.reduce((n, r) => n + r.points, 0),
    rounds: entries.reduce((n, r) => n + r.rounds, 0),
    count: entries.length,
    money,
  };
}
export function comparePlayers(average) {
  return (a, b) => {
    const difference = average
      ? BigInt(b.points) * BigInt(a.rounds) - BigInt(a.points) * BigInt(b.rounds)
      : BigInt(b.points) - BigInt(a.points);
    return (
      (difference > 0n ? 1 : difference < 0n ? -1 : 0) ||
      a.name.localeCompare(b.name, 'zh-Hant') ||
      a.id.localeCompare(b.id)
    );
  };
}
