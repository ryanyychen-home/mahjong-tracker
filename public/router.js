export function resolveRoute(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/sessions') return { page: 'sessions', section: 'sessions' };
  if (path === '/rankings') return { page: 'rankings', section: 'rankings' };
  if (path === '/payments') return { page: 'payments', section: 'payments' };
  const match = /^\/(sessions|players)\/([a-zA-Z0-9_-]+)$/.exec(path);
  if (match) {
    return {
      page: match[1] === 'sessions' ? 'session' : 'player',
      section: match[1] === 'sessions' ? 'sessions' : 'rankings',
      id: match[2],
    };
  }
  return { page: 'not-found', section: null };
}

export const isAppPath = (pathname) => resolveRoute(pathname).page !== 'not-found';

export function legacyDestination(hash) {
  if (hash === '#home' || !hash) return '/sessions';
  if (hash === '#rankings') return '/rankings';
  if (hash === '#trend') return '/rankings#trend';
  const match = /^#(session|player)\/([a-zA-Z0-9_-]+)$/.exec(hash);
  if (!match) return null;
  return `/${match[1] === 'session' ? 'sessions' : 'players'}/${match[2]}`;
}
