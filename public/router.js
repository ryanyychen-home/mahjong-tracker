export function resolveRoute(pathname) {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/sessions') return { page: 'sessions', section: 'sessions' };
  if (path === '/rankings') return { page: 'rankings', section: 'rankings' };
  if (path === '/profile') return { page: 'profile', section: 'profile' };
  if (path === '/install') return { page: 'install', section: null };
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

const isProfileUrl = (url) => {
  const [path, hash] = url.split('#');
  const route = resolveRoute(path.split('?')[0]);
  return (
    route.page === 'profile' ||
    route.page === 'player' ||
    (route.page === 'rankings' && hash === 'profile')
  );
};
export function profileNavigationState(source, destination, previous = {}) {
  const context = previous || {};
  if (context.profileSource === destination && context.profileParentState)
    return context.profileParentState;
  if (context.sessionSource === destination && context.sessionParentState)
    return context.sessionParentState;
  if (
    resolveRoute(destination.split(/[?#]/)[0]).page === 'session' &&
    (isProfileUrl(source) || resolveRoute(source.split(/[?#]/)[0]).page === 'rankings')
  ) {
    return { sessionSource: source, sessionParentState: context };
  }
  if (!isProfileUrl(destination)) return {};
  return {
    profileSource: isAppPath(source.split(/[?#]/)[0]) ? source : '/sessions',
    profileParentState: context,
  };
}
export function sessionReturn(source) {
  if (typeof source !== 'string') return { href: '/sessions', label: '返回牌局大廳' };
  if (isProfileUrl(source)) return { href: source, label: '返回個人戰績' };
  return resolveRoute(source.split(/[?#]/)[0]).page === 'rankings'
    ? { href: source, label: '返回排行榜' }
    : { href: '/sessions', label: '返回牌局大廳' };
}

export function profileReturn(source) {
  if (typeof source !== 'string') return { href: '/sessions', label: '返回牌局大廳' };
  const page = resolveRoute(source.split(/[?#]/)[0]).page;
  const labels = {
    sessions: '返回牌局大廳',
    session: '返回牌局',
    rankings: '返回排行榜',
    payments: '返回付款與收款',
    player: '返回玩家頁面',
    profile: '返回個人戰績',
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
