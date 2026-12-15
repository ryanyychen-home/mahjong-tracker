import { moneyMicros } from './money.js';
import { entryRounds } from './game-ranges.js';
export const settledSessions = (state) =>
  state.sessions.filter((s) => s.status === 'settled' && !s.deleted_at);

const hasResult = (result) =>
  Number.isSafeInteger(result?.points) && Number.isSafeInteger(result?.rounds) && result.rounds > 0;
const sessionOrderKey = (session) =>
  `${session.date || ''}\0${session.created_at || ''}\0${session.id}`;
const playerReports = (result) =>
  result.entries?.length
    ? result.entries
        .toSorted(
          (a, b) =>
            a.start_game - b.start_game ||
            a.end_game - b.end_game ||
            String(a.id || '').localeCompare(String(b.id || '')),
        )
        .map((entry) => ({ ...entry, rounds: entryRounds(entry) }))
    : [result];

export function playerGameStreaks(state, playerId) {
  const longest = { win: 0, loss: 0 };
  const current = { win: 0, loss: 0 };
  const sessions = settledSessions(state).toSorted((a, b) =>
    sessionOrderKey(a) < sessionOrderKey(b) ? -1 : sessionOrderKey(a) > sessionOrderKey(b) ? 1 : 0,
  );
  for (const session of sessions) {
    const result = session.participants.find((player) => player.id === playerId);
    if (!hasResult(result)) continue;
    for (const report of playerReports(result)) {
      if (!hasResult(report)) continue;
      current.win = report.points > 0 ? current.win + report.rounds : 0;
      current.loss = report.points < 0 ? current.loss + report.rounds : 0;
      longest.win = Math.max(longest.win, current.win);
      longest.loss = Math.max(longest.loss, current.loss);
    }
  }
  return longest;
}

export function playerGameRecords(state, playerId) {
  const records = { win: null, loss: null };
  for (const session of settledSessions(state)) {
    const result = session.participants.find((player) => player.id === playerId);
    if (!hasResult(result)) continue;
    for (const report of playerReports(result)) {
      if (!hasResult(report) || report.points === 0) continue;
      const key = report.points > 0 ? 'win' : 'loss';
      const previous = records[key];
      const difference = previous
        ? BigInt(report.points) * BigInt(previous.rounds) -
          BigInt(previous.points) * BigInt(report.rounds)
        : 0n;
      if (
        !previous ||
        (key === 'win' ? difference > 0n : difference < 0n) ||
        (difference === 0n && sessionOrderKey(session) >= sessionOrderKey(previous.session))
      ) {
        records[key] = {
          session,
          points: report.points,
          rounds: report.rounds,
          start_game: report.start_game,
          end_game: report.end_game,
          note: report.note || '',
        };
      }
    }
  }
  return records;
}

export function playerSessionStreaks(state, playerId) {
  const longest = { win: 0, loss: 0 };
  const current = { win: 0, loss: 0 };
  const sessions = settledSessions(state).toSorted((a, b) =>
    sessionOrderKey(a) < sessionOrderKey(b) ? -1 : sessionOrderKey(a) > sessionOrderKey(b) ? 1 : 0,
  );
  for (const session of sessions) {
    const result = session.participants.find((p) => p.id === playerId);
    if (!hasResult(result)) continue;
    current.win = result.points > 0 ? current.win + 1 : 0;
    current.loss = result.points < 0 ? current.loss + 1 : 0;
    longest.win = Math.max(longest.win, current.win);
    longest.loss = Math.max(longest.loss, current.loss);
  }
  return longest;
}

export function playerCurrentStreak(state, playerId, unit = 'session') {
  let streak = 0;
  const sessions = settledSessions(state).toSorted((a, b) =>
    sessionOrderKey(a) < sessionOrderKey(b) ? 1 : sessionOrderKey(a) > sessionOrderKey(b) ? -1 : 0,
  );
  for (const session of sessions) {
    const result = session.participants.find((player) => player.id === playerId);
    if (!hasResult(result)) continue;
    const reports = unit === 'game' ? playerReports(result).toReversed() : [result];
    for (const report of reports) {
      if (!hasResult(report)) continue;
      const direction = Math.sign(report.points);
      if (!direction || (streak && Math.sign(streak) !== direction)) return streak;
      streak += direction * (unit === 'game' ? report.rounds : 1);
    }
  }
  return streak;
}

function sharedGameResults(own, peer) {
  const ranged = (result) =>
    result.entries?.length &&
    result.entries.every(
      (entry) => Number.isSafeInteger(entry.start_game) && Number.isSafeInteger(entry.end_game),
    );
  if (!ranged(own) || !ranged(peer)) {
    const games = Math.min(own.rounds, peer.rounds);
    return { games, points: (own.points * games) / own.rounds };
  }
  let games = 0,
    points = 0;
  for (const report of playerReports(own)) {
    if (!hasResult(report)) continue;
    for (const other of playerReports(peer)) {
      if (!hasResult(other)) continue;
      const overlap = Math.max(
        0,
        Math.min(report.end_game, other.end_game) -
          Math.max(report.start_game, other.start_game) +
          1,
      );
      games += overlap;
      points += (report.points * overlap) / report.rounds;
    }
  }
  return { games, points };
}

export function playerTableCompanions(state, playerId) {
  const peers = new Map();
  const players = new Map(state.players.map((player) => [player.id, player]));
  for (const session of settledSessions(state)) {
    const own = session.participants.find((player) => player.id === playerId);
    if (!hasResult(own)) continue;
    for (const peer of session.participants) {
      if (peer.id === playerId || !hasResult(peer)) continue;
      const shared = sharedGameResults(own, peer);
      if (!shared.games) continue;
      if (!peers.has(peer.id))
        peers.set(peer.id, { player: players.get(peer.id) || peer, games: 0, points: 0 });
      const record = peers.get(peer.id);
      record.games += shared.games;
      record.points += shared.points;
    }
  }
  const records = [...peers.values()];
  const nameOrder = (a, b) =>
    a.player.name.localeCompare(b.player.name, 'zh-Hant') || a.player.id.localeCompare(b.player.id);
  const tieBreak = (a, b) => b.games - a.games || nameOrder(a, b);
  const totalOrder = (direction) => (a, b) => (a.points - b.points) * direction || tieBreak(a, b);
  const eligible = records.filter((record) => record.games >= 1);
  return {
    frequent: records.toSorted(tieBreak)[0] || null,
    blessing: eligible.filter((record) => record.points > 0).toSorted(totalOrder(-1))[0] || null,
    nemesis: eligible.filter((record) => record.points < 0).toSorted(totalOrder(1))[0] || null,
  };
}

export function sortPlayerHistory(sessions, playerId, order = 'newest') {
  return sessions.toSorted((a, b) => {
    if (order === 'amount-high' || order === 'amount-low') {
      const amount = (session) =>
        moneyMicros(
          session.participants.find((p) => p.id === playerId)?.points || 0,
          session.multiplier_units,
        );
      const difference = amount(a) - amount(b);
      if (difference) return (difference < 0n ? -1 : 1) * (order === 'amount-low' ? 1 : -1);
    }
    const dateOrder = sessionOrderKey(a).localeCompare(sessionOrderKey(b));
    return dateOrder * (order === 'oldest' ? 1 : -1);
  });
}

export function playerSessionRecords(state, playerId) {
  const records = { win: null, loss: null };
  const order = (session) => `${session.date || ''}\0${session.created_at || ''}\0${session.id}`;
  for (const session of settledSessions(state)) {
    const result = session.participants.find((p) => p.id === playerId);
    if (
      !Number.isSafeInteger(result?.points) ||
      !Number.isSafeInteger(result?.rounds) ||
      result.rounds <= 0 ||
      result.points === 0
    )
      continue;
    const key = result.points > 0 ? 'win' : 'loss';
    const previous = records[key];
    if (
      !previous ||
      (key === 'win' ? result.points > previous.points : result.points < previous.points) ||
      (result.points === previous.points && order(session) > order(previous.session))
    )
      records[key] = {
        session,
        points: result.points,
        rounds: result.rounds,
        note:
          result.note ||
          playerReports(result)
            .map((report) => report.note?.trim())
            .filter(Boolean)
            .join(' · '),
      };
  }
  return records;
}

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
      case 'average-money':
        difference = b.money * BigInt(a.rounds) - a.money * BigInt(b.rounds);
        break;
      case 'win-streak':
      case 'loss-streak':
      case 'game-win-streak':
      case 'game-loss-streak': {
        const key = metric.includes('win') ? 'win' : 'loss';
        const field = metric.startsWith('game-') ? 'gameStreaks' : 'streaks';
        const aCount = a[field]?.[key] || 0;
        const bCount = b[field]?.[key] || 0;
        if ((aCount === 0) !== (bCount === 0)) return aCount ? -1 : 1;
        difference = BigInt(bCount) - BigInt(aCount);
        break;
      }
      case 'total-money':
        difference = b.money - a.money;
        break;
      case 'max-win':
      case 'max-loss':
      case 'game-max-win':
      case 'game-max-loss': {
        const perGame = metric.startsWith('game-');
        const record = metric.includes('win') ? 'win' : 'loss';
        const field = perGame ? 'gameRecords' : 'sessionRecords';
        const aRecord = a[field]?.[record];
        const bRecord = b[field]?.[record];
        const aPoints = aRecord?.points;
        const bPoints = bRecord?.points;
        if ((aPoints == null) !== (bPoints == null)) return aPoints == null ? 1 : -1;
        difference =
          BigInt(bPoints ?? 0) * BigInt(perGame ? aRecord?.rounds || 1 : 1) -
          BigInt(aPoints ?? 0) * BigInt(perGame ? bRecord?.rounds || 1 : 1);
        // Largest losses rank first by their magnitude, while retaining negative display values.
        if (metric.includes('loss')) difference = -difference;
        break;
      }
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
