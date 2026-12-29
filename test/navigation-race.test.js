import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolveRoute, profileNavigationState } from '../public/router.js';

const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const refreshSource = source.slice(
  source.indexOf('async function refresh({'),
  source.indexOf('const popupLayers ='),
);
const navigationSource = source.slice(
  source.indexOf('async function visitPage('),
  source.indexOf('function scrollToPage()'),
);

function fixture() {
  const requests = [];
  const renders = [];
  const loads = [];
  const events = new Map();
  const location = { pathname: '/sessions', search: '', hash: '', origin: 'https://app.test' };
  const setUrl = (destination) => {
    const url = new URL(destination, location.origin);
    Object.assign(location, { pathname: url.pathname, search: url.search, hash: url.hash });
  };
  const history = {
    state: {},
    pushState(state, _, url) {
      this.state = state;
      setUrl(url);
    },
    replaceState(state, _, url) {
      this.state = state;
      setUrl(url);
    },
  };
  const context = {
    location,
    history,
    state: { players: [], playerId: 'me', version: 'cached' },
    pageHistory: {
      pushState: history.pushState.bind(history),
      replaceState: history.replaceState.bind(history),
      restore: () => ({ changed: true }),
      restoreScroll() {},
    },
    subtabScroll: { reset() {}, enter() {} },
    close() {},
    revalidateSessionPage: () => app.refresh({ resume: true }).catch(() => {}),
    stateRequest: 0,
    pageVisit: 0,
    pageLoading: false,
    pageReady: true,
    refreshingApp: false,
    paymentView: null,
    paymentError: '',
    pushSettingsLoad: null,
    loadedAssetVersion: 'current',
    lobbyHistoryExpanded: false,
    refreshBlocked: () => false,
    api(path) {
      if (path === 'notifications') return Promise.resolve({});
      return new Promise((resolve, reject) => requests.push({ path, resolve, reject }));
    },
    render: () => renders.push({ path: location.pathname, version: context.state.version }),
    renderMainContent: (_, html) => loads.push(html),
    nav: (section) => section,
    pageLoadingPlaceholder: () => ':loading',
    standaloneProfileView: () => false,
    performance: { now: () => 0 },
    disposeChatFit() {},
    disposeQuoteCanvas() {},
    disposeAnnouncementScroll() {},
    scoreRail: { dispose() {} },
    seasonalGreeting: { prepare() {} },
    scrollToPage() {},
    comparePlayerNames: () => 0,
    profileNavigationState,
    resolveRoute,
    $: (selector) => (selector === '#modal' ? { open: false } : null),
    document: { hidden: false, dispatchEvent() {} },
    CustomEvent: class {},
    window: {
      location: { reload: () => renders.push('RELOAD') },
      addEventListener: (name, listener) => events.set(name, listener),
    },
    refreshSessionTime() {},
    toast: (message) => renders.push({ error: message }),
  };
  const lifecycle = source.slice(
    source.indexOf("window.addEventListener('pageshow',"),
    source.indexOf('twoColumnSessions.addEventListener'),
  );
  const popstate = source.slice(
    source.indexOf("window.addEventListener('popstate',"),
    source.indexOf("window.addEventListener('hashchange',"),
  );
  const app = runInNewContext(
    `${refreshSource}\n${navigationSource}\n${lifecycle}\n${popstate}\n({refresh, visitPage, navigate})`,
    context,
  );
  const respond = async (request, version = 'fresh') => {
    request.resolve({ players: [], playerId: 'me', version, assetVersion: 'current' });
    // Let refresh(), its Promise.all(), and visitPage() complete.
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { ...app, context, events, requests, renders, loads, setUrl, respond };
}

test('Back to Sessions then immediately Rankings keeps the latest route in either response order', async () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const f = fixture();
    const back = f.visitPage();
    const rankings = f.navigate('/rankings');
    for (const index of order) await f.respond(f.requests[index], ['sessions', 'rankings'][index]);
    await Promise.all([back, rankings]);
    assert.equal(f.context.location.pathname, '/rankings');
    assert.deepEqual(f.renders, [{ path: '/rankings', version: 'rankings' }]);
    assert.equal(f.context.pageLoading, false);
    assert.equal(f.context.pageReady, true);
  }
});

test('a foreground refresh from Sessions cannot replace a newer Rankings visit', async () => {
  const f = fixture();
  const resume = f.refresh({ resume: true });
  const rankings = f.navigate('/rankings');
  await f.respond(f.requests[1], 'rankings');
  await f.respond(f.requests[0], 'old-sessions');
  await Promise.all([resume, rankings]);
  assert.deepEqual(f.renders, [{ path: '/rankings', version: 'rankings' }]);
});

test('overlapping page-cache restoration, popstate and a Rankings tap discard both restoration responses', async () => {
  const f = fixture();
  f.events.get('pageshow')({ persisted: true });
  f.events.get('popstate')();
  const rankings = f.navigate('/rankings');
  assert.equal(f.requests.length, 3);
  await f.respond(f.requests[2], 'rankings');
  await f.respond(f.requests[1], 'popstate');
  await f.respond(f.requests[0], 'page-cache');
  await rankings;
  assert.deepEqual(
    f.renders.filter((render) => render.version !== 'cached'),
    [{ path: '/rankings', version: 'rankings' }],
  );
  assert.equal(f.context.pageLoading, false);
});

test('an old navigation failure cannot show an error over a newer successful route', async () => {
  const f = fixture();
  const back = f.visitPage();
  const rankings = f.navigate('/rankings');
  await f.respond(f.requests[1], 'rankings');
  f.requests[0].reject(new Error('old network failure'));
  await Promise.all([back, rankings]);
  assert.deepEqual(f.renders, [{ path: '/rankings', version: 'rankings' }]);
  assert.equal(f.loads.length, 2, 'only the two loading shells were rendered');
});

test('a response cannot commit across a URL change before its popstate handler runs', async () => {
  const f = fixture();
  const rankings = f.navigate('/rankings');
  f.setUrl('/sessions');
  await f.respond(f.requests[0], 'old-rankings');
  await rankings;
  assert.deepEqual(f.renders, []);
  f.events.get('popstate')();
  await f.respond(f.requests[1], 'sessions');
  assert.deepEqual(f.renders, [
    { path: '/sessions', version: 'cached' },
    { path: '/sessions', version: 'sessions' },
  ]);
});

test('a navigation failure during the URL-to-popstate interval cannot render a stale error', async () => {
  const f = fixture();
  const rankings = f.navigate('/rankings');
  f.setUrl('/sessions');
  f.requests[0].reject(new Error('obsolete failure'));
  await rankings;
  assert.deepEqual(f.renders, []);
  assert.equal(f.loads.length, 1);
});

test('a manual refresh cannot reload a different route after history changes the URL', async () => {
  const f = fixture();
  const refresh = f.refresh({ manual: true });
  f.setUrl('/rankings#total');
  f.requests[0].resolve({ players: [], playerId: 'me', assetVersion: 'new-release' });
  await refresh;
  assert.deepEqual(f.renders, []);
});

test('changing only a subtab while data loads still allows the current page to finish loading', async () => {
  const f = fixture();
  const rankings = f.navigate('/rankings');
  f.setUrl('/rankings#trend');
  await f.respond(f.requests[0], 'rankings');
  await rankings;
  assert.deepEqual(f.renders, [{ path: '/rankings', version: 'rankings' }]);
  assert.equal(f.context.pageReady, true);
});

test('a previous revalidation finishing cannot unlock a newer navigation revalidation', async () => {
  const requests = [];
  const context = {
    resumeRequest: null,
    refresh: () => new Promise((resolve) => requests.push(resolve)),
  };
  const revalidate = runInNewContext(
    source.slice(
      source.indexOf('function revalidateSessionPage()'),
      source.indexOf("document.addEventListener('visibilitychange', resumeSessionPage)"),
    ) + '\nrevalidateSessionPage',
    context,
  );
  revalidate();
  revalidate();
  assert.equal(requests.length, 1);
  context.resumeRequest = null;
  revalidate();
  assert.equal(requests.length, 2);
  requests[0]();
  await new Promise((resolve) => setImmediate(resolve));
  revalidate();
  assert.equal(requests.length, 2);
  requests[1]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(context.resumeRequest, null);
});
