const pacificClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function pacificParts(now) {
  return Object.fromEntries(
    pacificClock.formatToParts(now).map(({ type, value }) => [type, value]),
  );
}

export function pacificDate(now = new Date()) {
  const { year, month, day } = pacificParts(now);
  return `${year}-${month}-${day}`;
}

const starts = new Map();
export function sessionStartTime(session) {
  const time = session.start_time || '08:00';
  const key = `${session.date}T${time}`;
  if (starts.has(key)) return starts.get(key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(session.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return null;
  const wallTime = Date.parse(`${key}:00Z`);
  if (!Number.isFinite(wallTime)) return null;
  const candidates = [];
  // Sample both sides of a DST transition to find every possible UTC offset.
  for (const delta of [-86400000, 0, 86400000]) {
    const probe = wallTime + delta;
    const p = pacificParts(new Date(probe));
    const offset = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - probe;
    const candidate = wallTime - offset;
    const local = pacificParts(new Date(candidate));
    if (`${local.year}-${local.month}-${local.day}T${local.hour}:${local.minute}` === key)
      candidates.push(candidate);
  }
  // Repeated fall-back times use the first occurrence; skipped spring times are invalid.
  const start = candidates.length ? Math.min(...candidates) : null;
  if (starts.size >= 1024) starts.clear();
  starts.set(key, start);
  return start;
}

export function sessionPhase(session, now = new Date()) {
  if (session.status !== 'active') return session.status;
  const start = sessionStartTime(session);
  return start === null || now.getTime() < start ? 'future' : 'active';
}
