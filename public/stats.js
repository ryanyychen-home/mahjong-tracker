import { moneyMicros } from './money.js';
import { entryRounds } from './game-ranges.js';
export const settledSessions = (state) =>
  state.sessions.filter((s) => s.status === 'settled' && !s.deleted_at);

export const rankingSessions = (state) =>
  state.sessions
    .filter((s) => ['active', 'settled'].includes(s.status) && !s.deleted_at)
    .map((s) => ({
      ...s,
      participants: s.participants.filter(
        (p) => Number.isSafeInteger(p.points) && Number.isSafeInteger(p.rounds) && p.rounds > 0,
      ),
    }))
    .filter((s) => s.participants.length);

// Session dates are calendar dates; UTC avoids daylight-saving changes in axis spacing.
export function trendTimeline(sessions) {
  const times = sessions.map((s) => Date.parse(`${s.date}T00:00:00Z`));
  const start = times[0] ?? 0;
  const end = times.at(-1) ?? start;
  const span = end - start;
  const guides = [];
  if (sessions.length) {
    const month = new Date(start);
    month.setUTCDate(1);
    if (month.getTime() < start) month.setUTCMonth(month.getUTCMonth() + 1);
    while (month.getTime() <= end) {
      guides.push({
        x: span ? 55 + ((month.getTime() - start) * 680) / span : 55,
        time: month.getTime(),
        label:
          month.getUTCMonth() === 0
            ? String(month.getUTCFullYear())
            : `${month.getUTCMonth() + 1}月`,
      });
      month.setUTCMonth(month.getUTCMonth() + 1);
    }
  }
  return {
    x: (index) =>
      span
        ? 55 + ((times[index] - start) * 680) / span
        : 55 + (index * 680) / Math.max(1, sessions.length - 1),
    guides,
    span,
  };
}

export function trendValues(sessions, playerId) {
  let total = 0;
  return sessions.map((session) => {
    total += session.participants.find((player) => player.id === playerId)?.points ?? 0;
    return total;
  });
}

export function trendPointDetails(sessions, playerId, sessionId) {
  const index = sessions.findIndex((s) => s.id === sessionId);
  const session = sessions[index];
  const result = session?.participants.find((p) => p.id === playerId);
  if (!result) return null;
  const day = sessions.filter(
    (s) => s.date === session.date && s.participants.some((p) => p.id === playerId),
  );
  const points = (s) => s.participants.find((p) => p.id === playerId)?.points ?? 0;
  return {
    session,
    points: result.points,
    dayPoints: day.reduce((sum, s) => sum + points(s), 0),
    daySessions: day.length,
    cumulative: sessions.slice(0, index + 1).reduce((sum, s) => sum + points(s), 0),
  };
}
export function playerTotals(state, player) {
  const sessions = rankingSessions(state);
  const entries = sessions.flatMap((s) => s.participants.filter((r) => r.id === player.id));
  const money = sessions.reduce(
    (sum, s) =>
      sum +
      s.participants
        .filter((r) => r.id === player.id)
        .reduce((n, r) => n + moneyMicros(r.points, s.multiplier_units), 0n),
    0n,
  );
  const reports = entries.flatMap((r) =>
    r.entries?.length
      ? r.entries.map((entry) => ({ points: entry.points, rounds: entryRounds(entry) }))
      : [r],
  );
  const wins = reports.reduce((sum, r) => sum + (r.points > 0 ? r.rounds : 0), 0);
  const losses = reports.reduce((sum, r) => sum + (r.points < 0 ? r.rounds : 0), 0);
  return {
    ...player,
    points: entries.reduce((n, r) => n + r.points, 0),
    rounds: entries.reduce((n, r) => n + r.rounds, 0),
    count: entries.length,
    wins,
    losses,
    money,
  };
}
export function comparePlayers(metric = 'total', direction = 'descending') {
  return (a, b) => {
    let difference;
    switch (metric) {
      case 'average':
        difference = BigInt(b.points) * BigInt(a.rounds) - BigInt(a.points) * BigInt(b.rounds);
        break;
      case 'rounds':
        difference = BigInt(b.rounds) - BigInt(a.rounds);
        break;
      case 'win-rate': {
        const aDecided = a.wins + a.losses;
        const bDecided = b.wins + b.losses;
        if ((aDecided === 0) !== (bDecided === 0)) return aDecided ? -1 : 1;
        difference = BigInt(b.wins) * BigInt(aDecided) - BigInt(a.wins) * BigInt(bDecided);
        break;
      }
      default:
        difference = BigInt(b.points) - BigInt(a.points);
    }
    if (direction === 'ascending') difference = -difference;
    return (
      (difference > 0n ? 1 : difference < 0n ? -1 : 0) ||
      a.name.localeCompare(b.name, 'zh-Hant') ||
      a.id.localeCompare(b.id)
    );
  };
}
