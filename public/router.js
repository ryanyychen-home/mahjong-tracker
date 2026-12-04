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

export function profileReturn(source) {
  if (typeof source !== 'string') return { href: '/sessions', label: '返回牌局大廳' };
  const page = resolveRoute(source.split(/[?#]/)[0]).page;
  const labels = {
    sessions: '返回牌局大廳',
    session: '返回牌局',
    rankings: '返回排行榜',
    payments: '返回付款與收款',
    player: '返回玩家頁面',
  };
  return labels[page]
    ? { href: source, label: labels[page] }
    : { href: '/sessions', label: '返回牌局大廳' };
}

export function legacyDestination(hash) {
  if (hash === '#home' || !hash) return '/sessions';
  if (hash === '#rankings') return '/rankings';
  if (hash === '#trend') return '/rankings#trend';
  const match = /^#(session|player)\/([a-zA-Z0-9_-]+)$/.exec(hash);
  if (!match) return null;
  return `/${match[1] === 'session' ? 'sessions' : 'players'}/${match[2]}`;
}
