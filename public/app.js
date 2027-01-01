import {
  openScoreEditor,
  closeScoreEditor,
  captureScoreEditor,
  finishScoreEditor,
  prepareScoreEditorCollapse,
  removeScoreRow,
  expandInitialScoreEditor,
} from './score-editor.js';
import { gameWeight, gameRangeLabel, sessionIncompleteGames } from './game-progress.js';
import { createSeasonalGreeting, seasonalGreetingContent } from './seasonal-greeting.js';
import { createToast } from './toast.js';
import { enableCentsInput } from './cents-input.js';
import {
  enableScoreSignControls,
  syncScoreSign,
  enableAutoGrowResultNotes,
  growResultNote,
} from './score-input.js';
import { enableFieldValidation, showFieldWarning } from './field-validation.js';
import { enableHistoryDisclosure, enableFloatingHistoryCollapse } from './history-disclosure.js';
import {
  enableDialogScrollLock,
  enableLightDismiss,
  enableLongPress,
  enableLayerEscape,
  createPopupLayers,
} from './dialog.js';
import { enableScrollSnowDimming } from './scroll-snow.js';
import { enableNewYearFireworksBounds } from './newyear-fireworks.js';
import { createPageHistory, createSubtabScroll } from './page-history.js';
import { installGuide } from './install-guide.js';
import { searchPlayers, playerPickerChoices } from './player-search.js';
import { fitSessionChat } from './session-chat.js';
import { enableTabIndicators } from './tab-indicators.js';
import { mountSessionScoreRail } from './session-score-rail.js';
import {
  announcementBanner,
  announcementMessage,
  announcementDismissal,
  enableAnnouncementScroll,
} from './announcements-ui.js';
import { mainNavigation, renderMainContent } from './navigation-ui.js';
import {
  escapeHtml as esc,
  confirmationActions,
  pencilIcon,
  currentStreakMarkup,
  companionRolePreview,
  playerLink,
  playerTitle,
  playerAvatarContent,
  playerAvatars,
  setFieldWarning,
  fieldValidationMessage,
  fieldWarningValueChanged,
} from './ui.js';
import { mountPushSettings, pushSettingsMarkup } from './push-settings.js';
import {
  pendingControl,
  confirmControl,
  revealResize,
  enableInlineReveals,
} from './interaction-feedback.js';
import { titleColors, titleColor } from './title-colors.js';
import { prepareProfilePhoto } from './avatar-photo.js';
import { pageLoadingPlaceholder } from './loading-state.js';
import { enablePlayerTitleSizing } from './title-sizing.js';
import { moneyMicros, moneyMarkup, MIN_PAYMENT_MICROS } from './money.js';
import {
  renderSession,
  sessionHeading,
  scoringFields,
  pointsFromForm,
  sessionGameCountField,
  sessionSettingsPanel,
  resultForm,
  inlineScoreForm,
  sessionStatus,
  sessionHistory,
  sessionBalanceWarning,
  gameResultLedger,
  nextGameEntry,
  selectSessionView,
} from './session-ui.js';
import {
  settledSessions,
  rankingSessions,
  playerTotals,
  playerSessionRecords,
  playerSessionStreaks,
  playerCurrentStreak,
  sortPlayerHistory,
  playerGameStreaks,
  playerGameRecords,
  playerTableCompanions,
  playerTableCompanionRankings,
  playerCompanionRoles,
  comparePlayers,
  playerRankingPlaces,
  trendTimeline,
  trendPointDetails,
} from './stats.js';
import { playerNameKey, comparePlayerNames } from './player-name.js';
import { formatZelle, zelleMarkup, confirmZelleCopy } from './zelle.js';
import {
  resolveRoute,
  isAppPath,
  legacyDestination,
  profileReturn,
  profileNavigationState,
  sessionReturn,
} from './router.js';
import { renderPayments, paymentMoney, refreshPaymentReminders } from './payments-ui.js';
import { pacificDate, sessionPhase } from './session-time.js';
import { playerNoteCloud } from './player-notes.js';
import { enableQuoteCanvas } from './quote-canvas.js';
import {
  handleGameSelection,
  gameRangeFromForm,
  enableGameSelectorScrolling,
  setSubstitutionVisibility,
} from './game-selector.js';
import { enablePullToRefresh } from './pull-refresh.js';
import { enablePokerPortal } from './poker-portal.js';
import {
  sessionGameWindow,
  sessionGamesOverview,
  sessionAdminPlayerPicker,
  sessionAdminPlayerChoices,
} from './session-games.js';
import { chartSessionDetails, toggleChartResults } from './chart-details.js';
import { chartPlayerSelector, chartPlayerPicker, bindChartPlayerPicker } from './chart-players.js';
import {
  defaultChartRange,
  presetChartRange,
  validateChartRange,
  chartRangeData,
  chartRangeControls,
} from './chart-range.js';

let chartRange = defaultChartRange();
let chartRangePreset = '30';
let paymentView = null,
  paymentError = '';
let state,
  chartPlayers = new Set(),
  chartPlayerId,
  chartSelection = null;
let stateRequest = 0;
let resumeRequest = null;
let pageVisit = 0;
let pageLoading = false;
let pageReady = false;
let lobbyHistoryExpanded = false;
let refreshingApp = false;
let switchingPlayer = false;
const membershipRequests = new Set();
const reminderRequests = new Set();
const loadedAssetVersion = new URL(import.meta.url).searchParams.get('v');
let disposeQuoteCanvas = () => {};
let disposeChatFit = () => {};
let disposeAnnouncementScroll = () => {};
const recordOrder = new Map();
const sessionScoreViews = new Map();
let scoreRail = { dispose() {}, toggle() {} };
const twoColumnSessions = window.matchMedia('(min-width: 850px)');
const $ = (s) => document.querySelector(s);
const subtabScroll = createSubtabScroll();
function selectedSubtab() {
  const tab = $('#app [data-page-subtabs] [role="tab"][aria-selected="true"]');
  return tab?.dataset.rankingView || tab?.dataset.paymentView || tab?.dataset.sessionView;
}
const seasonalGreeting = createSeasonalGreeting();
const dismissedAnnouncement = announcementDismissal();
let expandedAnnouncementId = null;
const pageHistory = createPageHistory({
  capture() {
    if (!pageReady) return null;
    subtabScroll.remember(selectedSubtab());
    return {
      nodes: [...$('#app').childNodes],
      title: document.title,
      state,
      paymentView,
      paymentError,
      scrolls: [...$('#app').querySelectorAll('*')]
        .filter((element) => element.scrollLeft || element.scrollTop)
        .map((element) => ({ element, x: element.scrollLeft, y: element.scrollTop })),
    };
  },
});

const number = (v, maximumFractionDigits = 2) =>
  new Intl.NumberFormat('zh-TW', { maximumFractionDigits }).format(v);
const points = (v, showLabel = true, decimals = 2) =>
  `${showLabel ? (v > 0 ? '贏 ' : v < 0 ? '輸 ' : '持平 ') : ''}${v > 0 ? '+' : v < 0 ? '−' : ''}${number(Math.abs(v) / 100, decimals)}`;
const amount = (v, showLabel = true, decimals = 2) => /* HTML */ `
  <span class="${v > 0 ? 'positive' : v < 0 ? 'negative' : ''}">
    ${points(v, showLabel, decimals)}
  </span>
`;
const settled = () => settledSessions(state);
const ranked = () => rankingSessions(state);
const totals = (p) => playerTotals(state, p);
const winPercentage = (p, decimals = 2) =>
  `<span class="${p.wins + p.losses && p.wins > p.losses ? 'positive' : p.wins + p.losses && p.wins < p.losses ? 'negative' : ''}">${p.wins + p.losses ? `${((p.wins / (p.wins + p.losses)) * 100).toFixed(decimals)}%` : '—'}</span>`;
const profileHistorySorts = [
  ['newest', '由新到舊'],
  ['oldest', '由舊到新'],
  ['amount-high', '輸贏金額高到低'],
  ['amount-low', '輸贏金額低到高'],
];
function sortedRecords(records, key) {
  if (key.startsWith('player:'))
    return sortPlayerHistory(records, key.slice(7), recordOrder.get(key));
  return recordOrder.get(key) === 'oldest' ? records : records.slice().reverse();
}
function recordSortButton(key) {
  if (key.startsWith('player:')) {
    const selected = recordOrder.get(key) || 'newest';
    const label = profileHistorySorts.find(([value]) => value === selected)[1];
    return `<button type="button" data-record-sort="${esc(key)}" aria-haspopup="dialog" aria-label="牌局歷史排序：${label}">${label} ⌄</button>`;
  }
  const oldest = recordOrder.get(key) === 'oldest';
  return `<button type="button" data-record-sort="${esc(key)}" title="切換為${oldest ? '由新到舊' : '由舊到新'}" aria-label="牌局紀錄排序，目前${oldest ? '由舊到新' : '由新到舊'}，點選切換">${oldest ? '由舊到新 ↑' : '由新到舊 ↓'}</button>`;
}
const pillToast = createToast($('#toast'), { activeDialog: () => $('#modal') });
const toast = pillToast.show;
const pendingZelleCopies = new WeakSet();
async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data.error), { status: r.status });
  return data;
}
let pushSettingsLoad;
function refreshBlocked() {
  return $('#modal').open || Boolean($('#app form[data-dirty="true"]'));
}
async function refresh({ manual = false, resume = false } = {}) {
  if (resume && (!pageReady || refreshingApp || refreshBlocked())) return;
  const previousState = state;
  const request = resume ? stateRequest : ++stateRequest;
  const requestPath = location.pathname + location.search;
  const onPayments = resolveRoute(location.pathname).page === 'payments';
  const [nextState, payments] = await Promise.all([
    api('state'),
    onPayments
      ? api('payments').then(
          (view) => ({ view }),
          (error) => ({ error: error.message }),
        )
      : null,
  ]);
  // History traversal can change the URL before popstate starts the next visit.
  // Request order alone cannot identify an obsolete response in that interval.
  if (
    request !== stateRequest ||
    requestPath !== location.pathname + location.search ||
    (manual && refreshBlocked())
  )
    return;
  if (resume && (state !== previousState || document.hidden || refreshBlocked())) return;
  nextState.players.sort(comparePlayerNames);
  if (resume && !payments && JSON.stringify(nextState) === JSON.stringify(previousState))
    return true;
  if (manual && loadedAssetVersion && nextState.assetVersion !== loadedAssetVersion) {
    window.location.reload();
    return;
  }
  const firstLoad = !state;
  state = nextState;
  pushSettingsLoad = state.playerId
    ? { playerId: state.playerId, promise: api('notifications').catch(() => null) }
    : null;
  document.dispatchEvent(
    new CustomEvent('app-icon-profile', { detail: { playerId: state.playerId } }),
  );
  paymentView = payments?.view ?? null;
  paymentError = payments?.error ?? '';
  pageReady = true;
  render();
  if (firstLoad && location.pathname !== '/install' && !state.playerId && !$('#modal').open)
    profileModal();
  if (
    !$('#modal').open &&
    location.pathname === '/sessions' &&
    location.hash.startsWith('#announcement-')
  ) {
    const id = location.hash.slice('#announcement-'.length);
    pageHistory.replaceState(history.state, '', location.pathname + location.search);
    if (state.announcement?.id === id) showAnnouncement(true);
    else toast('這則公告已移除或被新公告取代。');
  }
  return true;
}
const popupLayers = createPopupLayers({
  capture() {
    const dialog = $('#modal');
    const frame = {
      content: document.createDocumentFragment(),
      focus: document.activeElement,
      scroll: dialog.scrollTop,
      label: dialog.getAttribute('aria-labelledby'),
      style: dialog.getAttribute('style'),
    };
    frame.content.append(...$('#modal-body').childNodes);
    return frame;
  },
  restore(frame) {
    const dialog = $('#modal');
    $('#modal-body').replaceChildren(frame.content);
    for (const [name, value] of [
      ['aria-labelledby', frame.label],
      ['style', frame.style],
    ]) {
      if (value === null) dialog.removeAttribute(name);
      else dialog.setAttribute(name, value);
    }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = frame.scroll;
    if (frame.focus?.isConnected && !frame.focus.disabled)
      frame.focus.focus({ preventScroll: true });
    pillToast.sync();
  },
  display(html) {
    const dialog = $('#modal');
    dialog.removeAttribute('aria-labelledby');
    $('#modal-body').innerHTML = html;
    const heading = $('#modal-body h2');
    if (heading) {
      if (!heading.id) heading.id = 'modal-title';
      dialog.setAttribute('aria-labelledby', heading.id);
    }
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
    (
      dialog.querySelector('.confirmation-actions:has(.danger) [data-dismiss-modal]') ||
      $('#modal .close')
    ).focus({ preventScroll: true });
    pillToast.sync();
  },
  hide: () => $('#modal').close(),
});
function modal(html, options) {
  popupLayers.show(html, options);
}
function close() {
  popupLayers.close();
}
function dismissModal() {
  if ($('#modal form[data-saving="true"]')) return;
  popupLayers.back();
}
function resultLedgerModal(sessionId, playerId) {
  const session = state.sessions.find((s) => s.id === sessionId);
  const participant = session?.participants.find((p) => p.id === playerId);
  if (
    !participant ||
    sessionPhase(session) !== 'active' ||
    (!state.admin && playerId !== state.playerId)
  ) {
    close();
    return;
  }
  modal(
    `<h2>編輯${esc(participant.name)}的成績</h2>${gameResultLedger(session, participant, { amount })}`,
  );
}
function bindForm(id, fn, successMessage = '已儲存。', afterSave = null) {
  $(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = e.submitter;
    if (e.target.dataset.saving === 'true' || button?.getAttribute('aria-busy') === 'true') return;
    const data = new FormData(e.target);
    const finishPending = pendingControl(button);
    const form = e.target;
    const controls = [
      ...(form.closest('dialog') || form).querySelectorAll('button,input,select,textarea'),
    ].map((control) => [control, control.disabled]);
    for (const [control] of controls) control.disabled = true;
    form.dataset.saving = 'true';
    try {
      await fn(data);
      close();
      await refresh();
      afterSave?.();
      toast(successMessage);
    } catch (err) {
      toast(err.message);
    } finally {
      delete form.dataset.saving;
      for (const [control, disabled] of controls) control.disabled = disabled;
      finishPending();
    }
  });
}
async function switchPlayer(playerId, { undo = true } = {}) {
  if (switchingPlayer) return;
  const previous = state.playerId ?? null;
  if (playerId === previous) return close();
  if (
    $('#app form[data-dirty="true"]') &&
    !window.confirm('尚有未儲存的內容，確定要放棄並切換玩家？')
  )
    return;
  switchingPlayer = true;
  try {
    await api('profile', { playerId, expectedPlayerId: previous });
    close();
    await refresh();
    const selected = state.players.find((player) => player.id === playerId);
    if (playerId === null) profileModal();
    toast(
      selected ? `已切換為「${selected.name}」` : '已取消選擇玩家。',
      undo
        ? {
            onAction: async () => {
              if (state.playerId !== playerId) throw new Error('目前玩家已切換，無法復原。');
              await switchPlayer(previous, { undo: false });
            },
          }
        : {},
    );
  } catch (error) {
    toast(error.message);
  } finally {
    switchingPlayer = false;
  }
}

async function removeSessionMember(session, playerId, { leaving = false, onlyEmpty = false } = {}) {
  const key = `${session.id}:${playerId}`;
  if (membershipRequests.has(key)) return;
  const actor = state.playerId;
  if ($('#app form[data-dirty="true"]') && !window.confirm('此操作會放棄未儲存的內容，是否繼續？'))
    return;
  membershipRequests.add(key);
  try {
    await api(`sessions/${session.id}/${leaving ? 'leave' : 'remove-player'}`, {
      playerId,
      version: session.version,
      revision: session.revision,
      onlyEmpty,
    });
    close();
    await refresh();
    const player = state.players.find((entry) => entry.id === playerId);
    toast(
      leaving ? `已退出「${session.title || '日常牌局'}」` : `已移除「${player?.name || '玩家'}」`,
      onlyEmpty || leaving
        ? {
            onAction: async () => {
              if (state.playerId !== actor || (!leaving && !state.admin))
                throw new Error('目前身分已變更，請重新加入玩家。');
              if ($('#app form[data-dirty="true"]'))
                throw new Error('請先儲存目前成績，再重新加入玩家。');
              const current = state.sessions.find((entry) => entry.id === session.id);
              if (!current || current.status !== 'active') throw new Error('此牌局已無法加入。');
              await api(`sessions/${session.id}/${leaving ? 'join' : 'add-player'}`, {
                playerId,
                version: current.version,
              });
              await refresh();
              toast('已恢復加入牌局。');
            },
          }
        : {},
    );
  } finally {
    membershipRequests.delete(key);
  }
}
async function refreshApp() {
  if (refreshingApp || pageLoading) return;
  if (refreshBlocked()) {
    toast('請先儲存成績或關閉視窗，再重新整理。');
    return;
  }
  refreshingApp = true;
  seasonalGreeting.show();
  try {
    await refresh({ manual: true });
  } catch (error) {
    toast(error.message);
  } finally {
    refreshingApp = false;
  }
}
enablePullToRefresh(document, window, refreshApp);
enablePokerPortal();
function appearanceSettings() {
  const selected = document.documentElement.dataset.appearance || 'system';
  const icons = {
    light:
      '<circle cx="12" cy="12" r="4"/><path stroke-linecap="round" d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    system:
      '<rect x="3" y="4" width="18" height="13" rx="2"/><path stroke-linecap="round" d="M8 21h8m-4-4v4"/>',
    dark: '<path stroke-linejoin="round" d="M20.6 14.2A8.7 8.7 0 0 1 9.8 3.4 8.8 8.8 0 1 0 20.6 14.2Z"/>',
  };
  return /* HTML */ `
    <section class="appearance-settings" aria-label="外觀設定">
      <span>外觀</span>
      <div class="appearance-options" role="group" aria-label="外觀主題">
        <span class="appearance-indicator" aria-hidden="true"></span>
        ${[
          ['light', '淺色模式'],
          ['system', '跟隨系統'],
          ['dark', '深色模式'],
        ]
          .map(
            ([value, label]) =>
              `<button type="button" data-theme-choice="${value}" aria-label="${label}" title="${label}" aria-pressed="${value === selected}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">${icons[value]}</svg></button>`,
          )
          .join('')}
      </div>
    </section>
  `;
}
function accentSettings() {
  const selected = document.documentElement.dataset.accent || 'purple';
  const colors = [
    ['purple', '薰衣草紫'],
    ['blue', '天空藍'],
    ['teal', '湖水青'],
    ['green', '森林綠'],
    ['amber', '琥珀橙'],
    ['rose', '玫瑰粉'],
  ];
  return `<section class="accent-settings" aria-label="主題色設定"><span>主題色<small data-accent-label>${colors.find(([key]) => key === selected)?.[1] || colors[0][1]}</small></span><div class="accent-options" role="group" aria-label="主題色">${colors.map(([key, label]) => `<button type="button" data-accent-choice="${key}" data-accent-name="${label}" aria-label="${label}" title="${label}" aria-pressed="${key === selected}"><span class="accent-swatch" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m4 10 4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/></svg></span></button>`).join('')}</div></section>`;
}

async function currentProfileModal() {
  const playerId = state.playerId;
  const settings = await (pushSettingsLoad?.playerId === playerId
    ? pushSettingsLoad.promise
    : api('notifications').catch(() => null));
  if (state.playerId !== playerId) return;
  pushSettingsLoad = null;
  modal(settingsContent(settings));
  bindSettingsPopup(settings);
}
function settingsContent(notificationSettings) {
  const player = state.players.find((p) => p.id === state.playerId);
  if (!player)
    return `${appearanceSettings()}${accentSettings()}<div class="empty"><button type="button" data-stats-profile>選擇玩家</button></div>`;
  return /* HTML */ `
    <section class="settings-content">
      <h2>個人設定</h2>
      ${['christmas', 'newyear'].includes(document.documentElement.dataset.season)
        ? `<section class="app-icon-settings" aria-label="App 桌面圖示">
      <strong>App 桌面圖示</strong>
      <div class="app-icon-options" role="group" aria-label="選擇 App 圖示">
        ${[
          ['default', '預設', '/logo.png'],
          document.documentElement.dataset.season === 'newyear'
            ? ['theme', '新年', '/logo_newyear.png?v=2']
            : ['theme', '聖誕', '/logo_christmas.png?v=2'],
        ]
          .map(
            ([value, label, src]) =>
              `<button type="button" data-app-icon="${value}" aria-pressed="${value === (document.documentElement.dataset.appIcon || 'default')}"><img src="${src}" alt="" width="28" height="28" /><span>${label}</span></button>`,
          )
          .join('')}
      </div>
      <p class="subtle">
        重新加入主畫面以套用圖示變更。
        <a href="/install" data-install-help>教學 →</a>
      </p>
    </section>`
        : ''}
      ${appearanceSettings()} ${accentSettings()}
      <section class="profile-settings-card">
        <div class="profile-settings-summary">
          <div class="profile-photo">
            <span
              id="profile-avatar"
              class="avatar profile-settings-avatar"
              role="img"
              aria-label="${esc(player.name)}的玩家圖示"
            >
              ${playerAvatarContent(player)}
            </span>
          </div>
          <div class="profile-settings-identity">
            <div class="profile-settings-name">
              <div id="profile-name-display">
                <strong id="profile-current-name">${esc(player.name)}</strong>
                <span id="profile-current-title">${playerTitle(player)}</span>
              </div>
            </div>
            <button id="switch-profile" class="profile-switch-inline" type="button">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                aria-hidden="true"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4"
                />
              </svg>
              切換玩家
            </button>
          </div>
        </div>
      </section>
      ${pushSettingsMarkup(notificationSettings)}
    </section>
  `;
}
function bindSettingsPopup(notificationSettings) {
  const player = state.players.find((p) => p.id === state.playerId);
  if (!player) return;
  mountPushSettings($('#push-settings'), {
    settings: notificationSettings,
    api,
    playerId: player.id,
    playerName: player.name,
    toast,
  });
  $('#switch-profile').onclick = () => profileModal();
}
function editProfileModal() {
  const player = state.players.find((p) => p.id === state.playerId);
  if (!player) return profileModal();
  modal(/* HTML */ `
    <h2>編輯個人資料</h2>
    <section class="profile-settings-card">
      <div class="profile-settings-summary">
        <div class="profile-photo">
          <span
            id="profile-avatar"
            class="avatar profile-settings-avatar"
            role="img"
            aria-label="${esc(player.name)}的玩家圖示"
          >
            ${playerAvatarContent(player)}
          </span>
          <button
            id="edit-profile-photo"
            class="profile-photo-edit"
            type="button"
            aria-label="更換照片"
            title="更換照片"
          >
            ${pencilIcon}
          </button>
          <input id="profile-photo-file" type="file" accept="image/*" hidden />
        </div>
        <div class="profile-settings-identity">
          <div class="profile-settings-name">
            <div id="profile-name-display">
              <strong id="profile-current-name">${esc(player.name)}</strong>
              <span id="profile-current-title">${playerTitle(player)}</span>
              <button
                id="edit-profile-name"
                type="button"
                class="profile-name-edit"
                aria-label="更改姓名"
                title="更改姓名"
                aria-controls="profile-name-editor"
                aria-expanded="false"
              >
                ${pencilIcon}
              </button>
            </div>
            <form id="profile-name-editor" hidden>
              <label class="sr-only" for="edit-name">姓名</label>
              <input
                id="edit-name"
                name="name"
                value="${esc(player.name)}"
                required
                maxlength="12"
                autocomplete="name"
                aria-describedby="edit-name-feedback"
              />
              <button class="primary" type="submit">儲存</button>
              <button id="cancel-profile-name" type="button">取消</button>
              <p id="edit-name-feedback" class="field-warning" role="alert" hidden></p>
            </form>
          </div>
        </div>
      </div>
      <form id="profile-title-form" class="profile-settings-contact">
        <label for="edit-title">稱號（最多 7 字）</label>
        <div class="profile-settings-save profile-title-save">
          <input
            id="edit-title"
            name="title"
            value="${esc(player.title)}"
            placeholder="輸入稱號"
            aria-describedby="edit-title-feedback"
          />
          <details class="title-color-picker" id="title-color-picker">
            <summary id="title-color-toggle" aria-label="選擇稱號顏色" title="選擇稱號顏色">
              <span
                class="title-color-sample"
                data-title-color="${titleColor(player.title_color)}"
                aria-hidden="true"
              >
                字
              </span>
            </summary>
            <fieldset class="title-color-options">
              <legend class="sr-only">稱號顏色</legend>
              ${titleColors
                .map(
                  ([color, label]) => `<label class="title-color-option" title="${label}">
                <input type="radio" name="title_color" value="${color}" aria-label="${label}" ${titleColor(player.title_color) === color ? 'checked' : ''} />
                <span class="title-color-sample" data-title-color="${color}" aria-hidden="true">字</span>
              </label>`,
                )
                .join('')}
            </fieldset>
          </details>
          <button class="primary" type="submit">儲存</button>
        </div>
        <p id="edit-title-feedback" class="field-warning" role="alert" hidden></p>
      </form>
      <form id="profile-zelle-form" class="profile-settings-contact">
        <label for="edit-zelle">Zelle（電話或電子郵件）</label>
        <div class="profile-settings-save">
          <input
            id="edit-zelle"
            name="zelle"
            value="${esc(formatZelle(player.zelle))}"
            maxlength="254"
            placeholder="電話號碼或電子郵件"
            aria-describedby="edit-zelle-feedback"
          />
          <button class="primary" type="submit">儲存</button>
        </div>
        <p id="edit-zelle-feedback" class="field-warning" role="alert" hidden></p>
      </form>
    </section>
  `);
  const card = $('.profile-settings-card');
  const nameDisplay = $('#profile-name-display');
  const nameText = $('#profile-current-name');
  const nameEditor = $('#profile-name-editor');
  const editName = $('#edit-profile-name');
  const nameInput = $('#edit-name');
  const nameFeedback = $('#edit-name-feedback');
  const zelleInput = $('#edit-zelle');
  const zelleFeedback = $('#edit-zelle-feedback');
  const titleInput = $('#edit-title');
  const titleFeedback = $('#edit-title-feedback');
  const titleForm = $('#profile-title-form');
  const colorPicker = $('#title-color-picker');
  const colorToggle = $('#title-color-toggle');
  const titleDisplay = $('#profile-current-title');
  const colorInputs = [...titleForm.querySelectorAll('[name="title_color"]')];
  const updateTitlePreview = () => {
    const color = titleColor(titleForm.elements.title_color.value);
    titleDisplay.innerHTML = playerTitle({ ...player, title_color: color });
    colorToggle.querySelector('[data-title-color]').dataset.titleColor = color;
    colorToggle.setAttribute(
      'aria-label',
      `稱號顏色：${titleColors.find(([value]) => value === color)[1]}`,
    );
  };
  updateTitlePreview();
  titleForm.addEventListener('change', async (event) => {
    if (event.target.name !== 'title_color') return;
    const color = event.target.value;
    if (saving) return;
    updateTitlePreview();
    colorPicker.open = false;
    colorToggle.focus();
    if (color === player.title_color) return;
    setSaving(true);
    try {
      await api('profile/update', {
        playerId: player.id,
        version: player.version,
        name: player.name,
        title: player.title,
        zelle: player.zelle,
        title_color: color,
      });
      await refresh();
      Object.assign(
        player,
        state.players.find((p) => p.id === player.id),
      );
    } catch (error) {
      toast(error.message);
    } finally {
      for (const radio of colorInputs) radio.checked = radio.value === player.title_color;
      updateTitlePreview();
      setSaving(false);
    }
  });
  colorPicker.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !colorPicker.open) return;
    event.preventDefault();
    event.stopPropagation();
    colorPicker.open = false;
    colorToggle.focus();
  });
  card.addEventListener('click', (event) => {
    if (!colorPicker.contains(event.target)) colorPicker.open = false;
  });
  titleInput.addEventListener('input', () => {
    const message = Array.from(titleInput.value.trim()).length > 7 ? '稱號最多 7 字。' : '';
    titleInput.setCustomValidity(message);
    setFieldWarning(titleInput, titleFeedback, message);
  });
  titleInput.addEventListener('invalid', (event) => {
    event.preventDefault();
    setFieldWarning(titleInput, titleFeedback, titleInput.validationMessage);
    titleInput.focus();
  });
  const avatar = $('#profile-avatar');
  const photoButton = $('#edit-profile-photo');
  const photoInput = $('#profile-photo-file');
  const finishNameEdit = () => {
    nameInput.value = player.name;
    nameInput.setCustomValidity('');
    setFieldWarning(nameInput, nameFeedback, '');
    nameEditor.hidden = true;
    nameDisplay.hidden = false;
    editName.setAttribute('aria-expanded', 'false');
    editName.focus();
  };
  editName.onclick = () => {
    nameDisplay.hidden = true;
    nameEditor.hidden = false;
    editName.setAttribute('aria-expanded', 'true');
    nameInput.focus();
    nameInput.select();
  };
  $('#cancel-profile-name').onclick = finishNameEdit;
  nameInput.addEventListener('invalid', (event) => {
    event.preventDefault();
    setFieldWarning(
      nameInput,
      nameFeedback,
      nameInput.validity.valueMissing ? '請填寫姓名。' : nameInput.validationMessage,
    );
    nameInput.focus();
  });
  zelleInput.addEventListener('input', () => setFieldWarning(zelleInput, zelleFeedback, ''));
  nameInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    finishNameEdit();
  });
  nameInput.addEventListener('input', () => {
    const key = playerNameKey(nameInput.value);
    const duplicate =
      key !== playerNameKey(player.name) &&
      state.players.some((p) => p.id !== player.id && playerNameKey(p.name) === key);
    const message = duplicate ? '此姓名已被使用，請使用其他姓名。' : '';
    nameInput.setCustomValidity(message);
    setFieldWarning(nameInput, nameFeedback, message);
  });
  let saving = false;
  const buttons = [...card.querySelectorAll('button')];
  const setSaving = (value) => {
    saving = value;
    buttons.forEach((button) => (button.disabled = value));
    colorInputs.forEach((radio) => (radio.disabled = value));
  };
  photoButton.onclick = () => photoInput.click();
  photoInput.oncancel = () => photoButton.focus({ preventScroll: true });
  photoInput.onchange = async () => {
    const file = photoInput.files[0];
    photoInput.value = '';
    if (!file || saving) return;
    const finishPending = pendingControl(photoButton);
    setSaving(true);
    try {
      const png = await prepareProfilePhoto(file).catch(() => {
        throw new Error('無法處理這張照片，請選擇其他圖片。');
      });
      if (!card.isConnected || !$('#modal').open) return;
      const { avatarVersion } = await api('profile/avatar', { playerId: player.id, png });
      player.avatarVersion = avatarVersion;
      avatar.innerHTML = playerAvatarContent(player);
      await refresh();
      confirmControl(avatar);
      toast('玩家照片已更新。');
    } catch (error) {
      toast(error.message);
    } finally {
      setSaving(false);
      finishPending();
    }
  };
  const bindProfileField = (form, field) => {
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (saving) return;
      const formData = new FormData(form);
      const value = formData.get(field);
      const input = form.elements[field];
      const inputs = [...form.querySelectorAll('input')];
      const finishPending = pendingControl(event.submitter);
      inputs.forEach((element) => (element.disabled = true));
      setSaving(true);
      try {
        await api('profile/update', {
          name: player.name,
          title: player.title,
          title_color: field === 'title' ? formData.get('title_color') : player.title_color,
          zelle: player.zelle,
          [field]: value,
          playerId: player.id,
          version: player.version,
        });
        await refresh();
        Object.assign(
          player,
          state.players.find((p) => p.id === player.id),
        );
        nameText.textContent = player.name;
        $('#profile-current-title').innerHTML = playerTitle(player);
        avatar.innerHTML = playerAvatarContent(player);
        avatar.setAttribute('aria-label', `${player.name}的玩家圖示`);
        if (field === 'name') finishNameEdit();
        else if (field === 'title') {
          titleInput.value = player.title;
          for (const radio of titleForm.elements.title_color)
            radio.checked = radio.value === player.title_color;
          updateTitlePreview();
          setFieldWarning(titleInput, titleFeedback, '');
        } else {
          zelleInput.value = formatZelle(player.zelle);
          setFieldWarning(zelleInput, zelleFeedback, '');
        }
        toast(
          field === 'name' ? '姓名已更新。' : field === 'title' ? '稱號已更新。' : 'Zelle 已更新。',
        );
        confirmControl(field === 'name' ? nameText : input);
      } catch (error) {
        if (error.status === 400 || (field === 'name' && error.message.startsWith('此姓名'))) {
          const feedback = form.querySelector('[role="alert"]');
          setFieldWarning(input, feedback, error.message);
          input.focus();
        } else toast(error.message);
      } finally {
        inputs.forEach((element) => (element.disabled = false));
        setSaving(false);
        finishPending();
        if (field === 'name' && nameEditor.hidden) editName.focus();
      }
    });
  };
  bindProfileField(nameEditor, 'name');
  bindProfileField($('#profile-title-form'), 'title');
  bindProfileField($('#profile-zelle-form'), 'zelle');
}

function profileModal({ query = '' } = {}) {
  const choices = playerPickerChoices;
  modal(/* HTML */ `
    <h2>選擇玩家</h2>
    <label for="player-search">搜尋或建立玩家</label>
    <input
      id="player-search"
      type="search"
      placeholder="輸入玩家姓名"
      autocomplete="off"
      value="${esc(query)}"
    />
    <p id="player-search-status" class="subtle" role="status"></p>
    <div
      id="player-choices"
      class="profile-list"
      role="region"
      aria-label="玩家搜尋結果"
      tabindex="0"
    ></div>
  `);
  const search = $('#player-search');
  const updateChoices = () => {
    const name = search.value.trim();
    const { exact, partial, approximate, canCreate } = searchPlayers(state.players, name);
    const direct = [...exact, ...partial];
    const count = direct.length + approximate.length;
    $('#player-search-status').textContent = name
      ? count
        ? `找到 ${count} 位玩家`
        : '找不到符合的玩家。'
      : state.players.length
        ? `共 ${state.players.length} 位玩家`
        : '輸入姓名，建立第一位玩家。';
    $('#player-choices').innerHTML =
      choices(direct) +
      (approximate.length
        ? `<p class="player-search-group">相近姓名</p>${choices(approximate)}`
        : '') +
      (canCreate
        ? `<button type="button" class="choice primary" data-create-profile>建立「${esc(name)}」</button>`
        : '') +
      (name.length > 12 && !count ? '<p class="negative">姓名最多 12 字。</p>' : '');
  };
  search.addEventListener('input', updateChoices);
  $('#player-choices').addEventListener('click', (event) => {
    if (!event.target.closest('[data-create-profile]')) return;
    const name = search.value.trim();
    if (
      !name ||
      name.length > 12 ||
      state.players.some((p) => playerNameKey(p.name) === playerNameKey(name))
    )
      return;
    modal(/* HTML */ `
      <h2>建立「${esc(name)}」</h2>
      <p>建立後將切換為此玩家。</p>
      <form id="profile-form">
        <label for="zelle">Zelle（選填，電話或電子郵件）</label>
        <input id="zelle" name="zelle" placeholder="電話號碼或電子郵件" maxlength="254" />
        ${confirmationActions('建立並使用')}
      </form>
    `);
    bindForm(
      '#profile-form',
      (data) => api('players', { name, zelle: data.get('zelle') }),
      '已建立並切換玩家。',
    );
  });
  updateChoices();
}
function nav(active) {
  return mainNavigation(active === 'rankings' && location.hash === '#profile' ? 'profile' : active);
}

function sessionCard(s) {
  return /* HTML */ `
    <article class="card session-card">
      ${sessionHeading(s, { admin: state.admin })}
      <div class="session-meta">
        <span>
          底／台
          <strong>${s.base_units / 100}／${s.tai_units / 100}</strong>
        </span>
        <span>
          倍率
          <strong>${s.multiplier_units / 10000}×</strong>
        </span>
        <span>
          總將數
          <strong>${s.total_rounds}</strong>
        </span>
      </div>
      ${sessionBalanceWarning(s)}
      <div class="session-foot">${playerAvatars(s.participants, state.playerId)}</div>
    </article>
  `;
}
function home() {
  const now = new Date();
  const historyLimit = twoColumnSessions.matches ? 6 : 3;
  const active = state.sessions.filter((s) => sessionPhase(s, now) === 'active').reverse(),
    future = state.sessions
      .filter((s) => sessionPhase(s, now) === 'future')
      .sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          (a.start_time || '08:00').localeCompare(b.start_time || '08:00'),
      ),
    history = settled().slice().reverse(),
    me = state.players.find((p) => p.id === state.playerId);
  const tagline =
    '<span>有<strong class="tagline-win">胡</strong>同享、</span>' +
    '<span>有<strong class="tagline-loss">槍</strong>同擔</span>';
  return /* HTML */ `
    <div class="intro welcome-intro">
      <div>
        <h1 class="welcome-heading${seasonalGreeting.isActive() ? ' is-seasonal-greeting' : ''}">
          <span class="welcome-usual-greeting" ${seasonalGreeting.isActive() ? 'inert' : ''}>
            ${me
              ? `<a class="welcome-profile-link" href="/profile" aria-label="查看${esc(me.name)}的戰績">${esc(me.name)}</a>，上桌了。`
              : '好牌局，慢慢記。'}
          </span>
          <span class="welcome-festive-greeting" aria-hidden="true">
            ${seasonalGreetingContent(document.documentElement.dataset.season)}
          </span>
        </h1>
        <p class="welcome-tagline">
          ${tagline}
          <span class="welcome-snowman" aria-hidden="true"></span>
        </p>
      </div>
      ${state.admin ? '<button class="primary" data-action="create">＋ 建立牌局</button>' : ''}
    </div>
    ${active.length ? `<div class="sessions-grid">${active.map(sessionCard).join('')}</div>` : ''}
    ${future.length
      ? `<div class="section-head"><h2>未來牌局</h2><span class="subtle">${future.length} 場牌局</span></div>
        <div class="sessions-grid">${future.map(sessionCard).join('')}</div>`
      : ''}
    ${active.length && history.length
      ? '<hr class="session-separator" aria-label="已結算牌局">'
      : ''}
    ${history.length ? sessionHistory(history.slice(0, historyLimit), state, { amount }) : ''}
    ${history.length > historyLimit
      ? /* HTML */ `
          <details class="session-history" id="earlier-sessions">
            <summary>
              <span class="history-expand">查看較早的 ${history.length - historyLimit} 場牌局</span>
              <span class="history-collapse">收合較早牌局</span>
              <svg
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                aria-hidden="true"
              >
                <path d="m5 7.5 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </summary>
            ${sessionHistory(history.slice(historyLimit), state, { amount })}
          </details>
        `
      : ''}
    ${!active.length && !future.length && !history.length
      ? '<div class="empty">還沒有牌局，由管理員建立下一場相聚。</div>'
      : ''}
  `;
}
function sessionPage(id) {
  return renderSession(
    state.sessions.find((s) => s.id === id),
    state,
    {
      amount,
      number,
      view: location.hash.slice(1),
      scoresExpanded: sessionScoreViews.get(id)?.expanded || false,
      scoresPage: sessionScoreViews.get(id)?.page || 0,
      back: sessionReturn(window.history.state?.sessionSource),
    },
  );
}
const rankingMetrics = [
  ['total', '累積輸贏', null, '整體表現'],
  ['total-money', '累積輸贏 – $'],
  ['average', '平均每將'],
  ['average-money', '平均每將 – $'],
  ['rounds', '參與將數'],
  ['win-rate', '勝率'],
  ['game-max-win', '贏（將）', '單將最高贏分', '最高紀錄'],
  ['game-max-loss', '輸（將）', '單將最高輸分'],
  ['max-win', '贏（場）', '單場最高贏分'],
  ['max-loss', '輸（場）', '單場最高輸分'],
  ['game-win-streak', '連勝（將）', '最長連勝（將）', '最長連勝／連敗'],
  ['game-loss-streak', '連敗（將）', '最長連敗（將）'],
  ['win-streak', '連勝（場）', '最長連勝（場）'],
  ['loss-streak', '連敗（場）', '最長連敗（場）'],
];
const rankingRecord = (player, metric) =>
  player[metric.startsWith('game-') ? 'gameRecords' : 'sessionRecords'][
    metric.includes('win') ? 'win' : 'loss'
  ];
const rankingStreak = (player, metric) =>
  player[metric.startsWith('game-') ? 'gameStreaks' : 'streaks'][
    metric.includes('win') ? 'win' : 'loss'
  ];
function rankingValue(player, metric) {
  if (metric === 'average-money') {
    const divisor = gameWeight(player.rounds) * 10000n;
    const absolute = (player.money < 0n ? -player.money : player.money) * 4n;
    const rounded = ((absolute + divisor / 2n) / divisor) * 10000n;
    return moneyMarkup(player.money < 0n ? -rounded : rounded, false);
  }
  if (metric.includes('streak')) {
    const count = rankingStreak(player, metric);
    return count
      ? `<span class="${metric.includes('win') ? 'positive' : 'negative'}">${count} ${metric.startsWith('game-') ? '將' : '場'}</span>`
      : `<span class="muted">0 ${metric.startsWith('game-') ? '將' : '場'}</span>`;
  }
  if (metric === 'total-money') return moneyMarkup(player.money, false);
  if (metric === 'rounds') return `${number(player.rounds)} 將`;
  if (metric === 'win-rate') return winPercentage(player);
  if (metric.includes('max-win') || metric.includes('max-loss')) {
    const record = rankingRecord(player, metric);
    return record
      ? `<a class="ranking-record-link" href="/sessions/${encodeURIComponent(record.session.id)}" title="${esc(record.session.title || '日常牌局')}">${amount(metric.startsWith('game-') ? record.points / record.rounds : record.points, false)}<small>${esc(record.session.date)} · ${number(record.rounds)} 將${metric.startsWith('game-') && record.rounds > 1 ? '均分' : ''}</small></a>`
      : '<span class="muted">0</span>';
  }
  return amount(metric === 'average' ? player.points / player.rounds : player.points, false);
}

function rankingSortFromHash(hash) {
  const [key, order] = hash.slice(1).split(':');
  return {
    metric: rankingMetrics.some(([metric]) => metric === key) ? key : 'total',
    direction: order === 'asc' ? 'ascending' : 'descending',
  };
}

function openRankingPicker() {
  const { metric } = rankingSortFromHash(location.hash);
  const dialog = $('#modal');
  modal(`<section class="ranking-stat-picker">
    <div class="ranking-sheet-handle" aria-hidden="true"></div>
    <h2 id="ranking-picker-title">排行統計</h2>
    <div class="ranking-stat-options" role="listbox" aria-label="選擇排行統計">
      ${rankingMetrics.map(([key, label, , group]) => `${group ? `<div class="ranking-stat-group" role="presentation">${group}</div>` : ''}<button type="button" role="option" tabindex="${key === metric ? '0' : '-1'}" class="ranking-metric-option" data-ranking-metric-value="${key}" aria-selected="${key === metric}"><span>${label}</span>${key === metric ? '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m4 10 4 4 8-8" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}</button>`).join('')}
    </div>
  </section>`);
  dialog.setAttribute('aria-labelledby', 'ranking-picker-title');
  $('#ranking-metric').setAttribute('aria-expanded', 'true');
  dialog.addEventListener(
    'close',
    () => {
      dialog.removeAttribute('aria-labelledby');
      $('#ranking-metric')?.setAttribute('aria-expanded', 'false');
    },
    { once: true },
  );
  $('.ranking-stat-options [aria-selected="true"]').focus({ preventScroll: true });
}

function standaloneProfileView(route = resolveRoute(location.pathname)) {
  return (
    route.page === 'profile' ||
    route.page === 'player' ||
    (route.page === 'rankings' && location.hash === '#profile')
  );
}
function rankings(profileId = null) {
  const views = [
    ['total', '玩家排行'],
    ['trend', '輸贏走勢'],
  ];
  const requested = location.hash.slice(1);
  const view =
    profileId || standaloneProfileView()
      ? 'profile'
      : views.some(([key]) => key === requested)
        ? requested
        : 'total';
  const standaloneProfile = standaloneProfileView();
  const { metric, direction } = rankingSortFromHash(location.hash);
  const rows = state.players
    .map((player) => ({
      ...totals(player),
      sessionRecords: playerSessionRecords(state, player.id),
      streaks: playerSessionStreaks(state, player.id),
      gameStreaks: playerGameStreaks(state, player.id),
      gameRecords: playerGameRecords(state, player.id),
    }))
    .filter((p) => p.rounds > 0);
  const sortedPlayers = rows.toSorted(comparePlayers(metric, direction));
  const places = playerRankingPlaces(sortedPlayers, metric);
  const recordMetric = metric.includes('max-win') || metric.includes('max-loss');
  const [, metricLabel, fullLabel] = rankingMetrics.find(([key]) => key === metric);
  const selectedMetricLabel = fullLabel || metricLabel;
  const table = () => /* HTML */ `
    <div class="rankings-content">
      <div class="ranking-controls">
        <div class="ranking-select">
          <button
            id="ranking-metric"
            class="ranking-select-trigger"
            type="button"
            data-ranking-menu
            aria-label="排行統計：${selectedMetricLabel}"
            aria-haspopup="dialog"
            aria-controls="modal"
            aria-expanded="false"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              aria-hidden="true"
            >
              <path d="M4 7h7m4 0h5M4 17h3m4 0h9" stroke-linecap="round" />
              <circle cx="13" cy="7" r="2" />
              <circle cx="9" cy="17" r="2" />
            </svg>
            <span>${selectedMetricLabel}</span>
          </button>
        </div>
      </div>
      ${recordMetric ? '<p class="ranking-record-caption">點選分數查看牌局</p>' : ''}
      ${rows.length
        ? /* HTML */ `
            <table class="player-rankings">
              <thead>
                <tr>
                  <th scope="col">名次／玩家</th>
                  <th scope="col" aria-sort="${direction}">
                    <button
                      type="button"
                      class="ranking-direction"
                      data-ranking-direction
                      aria-label="${metricLabel}，${direction === 'descending'
                        ? '目前由大到小，切換為由小到大'
                        : '目前由小到大，切換為由大到小'}"
                      title="切換排序方向"
                    >
                      <span>${metricLabel}</span>
                      <span aria-hidden="true">${direction === 'descending' ? '↓' : '↑'}</span>
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                ${sortedPlayers
                  .map(
                    (p, i) => /* HTML */ `
                      <tr class="${p.id === state.playerId ? 'current-player-row' : ''}">
                        <td>
                          <div class="ranking-player">
                            <span class="ranking-place">${places[i]}</span>
                            <div class="ranking-player-info">
                              ${playerLink(p, { avatar: true })}
                              <small>
                                ${[
                                  metric !== 'rounds' ? `${number(p.rounds)} 將` : '',
                                  metric !== 'win-rate' ? `勝率 ${winPercentage(p)}` : '',
                                  metric !== 'total' ? `${amount(p.points, false)} 點` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>${rankingValue(p, metric)}</td>
                      </tr>
                    `,
                  )
                  .join('')}
              </tbody>
            </table>
          `
        : '<div class="empty">尚無已填寫的成績。</div>'}
    </div>
  `;
  return /* HTML */ `
    <h1 class="sr-only">${standaloneProfile ? '個人戰績' : '排行與走勢'}</h1>
    ${standaloneProfile
      ? ''
      : `    <div class="ranking-tabs ranking-views" data-page-subtabs role="tablist" aria-label="排行檢視">
      ${views
        .map(
          ([key, label]) => /* HTML */ `
            <button
              type="button"
              role="tab"
              id="ranking-tab-${key}"
              data-ranking-view="${key}"
              aria-selected="${key === view}"
              aria-controls="ranking-panel"
              tabindex="${key === view ? '0' : '-1'}"
            >
              ${label}
            </button>
          `,
        )
        .join('')}
    </div>`}
    <div
      id="ranking-panel"
      ${standaloneProfile
        ? ''
        : `role="tabpanel" aria-labelledby="ranking-tab-${view}" tabindex="0"`}
    >
      ${view === 'trend'
        ? trend()
        : view === 'profile'
          ? playerStats(profileId || state.playerId, rows)
          : table()}
    </div>
  `;
}
function playerHistoryCards(sessions, playerId) {
  return `<div class="sessions-grid profile-history-list">${sessions
    .map((s) => {
      const r = s.participants.find((r) => r.id === playerId);
      return /* HTML */ `
        <a href="/sessions/${esc(s.id)}">
          <article class="profile-history-card">
            <div class="card-top">
              <div>
                <small>${s.date}</small>
                <h3 title="${esc(s.title || '日常牌局')}">${esc(s.title || '日常牌局')}</h3>
                <small>${r.rounds} 將</small>
              </div>
              <div>
                <strong>${amount(r.points)}</strong>
                <p>${moneyMarkup(moneyMicros(r.points, s.multiplier_units))}</p>
                <small>
                  ${s.multiplier_units / 10000}× · 底／台
                  ${s.base_units / 100}／${s.tai_units / 100}
                </small>
              </div>
            </div>
          </article>
        </a>
      `;
    })
    .join('')}</div>`;
}
const companionCategories = [
  ['frequent', '最常同桌'],
  ['blessing', '同桌福星'],
  ['nemesis', '同桌剋星'],
];
function openCompanionRankings(
  playerId,
  category = 'frequent',
  focusCategory = false,
  reverse = false,
) {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || !companionCategories.some(([key]) => key === category)) return;
  const records = (reverse ? playerCompanionRoles : playerTableCompanionRankings)(state, playerId)[
    category
  ];
  modal(
    `<section class="ranking-stat-picker companion-picker">
    <div class="ranking-sheet-handle" aria-hidden="true"></div>
    <h2 id="companion-picker-title">${esc(player.name)}${reverse ? '是誰的…' : '的同桌排行'}</h2>
    <div class="ranking-tabs companion-tabs" role="group" aria-label="同桌排行類別">
      ${companionCategories.map(([key, label]) => `<button type="button" data-companion-category="${key}" data-companion-player="${esc(playerId)}" data-companion-reverse="${reverse}" aria-pressed="${key === category}">${label}</button>`).join('')}
    </div>
    <div class="companion-list-head" aria-hidden="true"><span>玩家</span><span>${reverse ? '對方輸贏' : '累積輸贏'}</span><span>將數</span></div>
    <div class="companion-list-scroll">
      ${records.length ? `<ol class="companion-list">${records.map((record, index) => `<li><span class="companion-position">${index + 1}</span><div class="companion-player">${playerLink(record.player, { avatar: true, showTitle: false })}</div><span class="companion-total">${amount(record.points, false)}</span><span class="companion-detail">${record.games} 將</span></li>`).join('')}</ol>` : '<p class="empty" role="status">尚無紀錄</p>'}
    </div>
  </section>`,
    { replace: focusCategory && Boolean($('#modal .companion-picker')) },
  );
  if (focusCategory)
    $('#modal')
      .querySelector(`[data-companion-category="${category}"]`)
      .focus({ preventScroll: true });
}

function playerStats(id, rows) {
  const p = state.players.find((p) => p.id === id);
  if (!p)
    return id
      ? '<div class="empty">找不到玩家。</div>'
      : `<div class="empty"><p>選擇玩家後查看個人戰績。</p><button type="button" data-stats-profile>選擇玩家</button></div>`;
  const t = rows.find((row) => row.id === id) || totals(p),
    history = sortedRecords(
      ranked().filter((s) => s.participants.some((r) => r.id === id)),
      `player:${id}`,
    );
  const back =
    window.history.state?.profileSource || resolveRoute(location.pathname).page === 'player'
      ? profileReturn(window.history.state?.profileSource)
      : null;
  const rank = rows.some((row) => row.id === id)
    ? rows.filter((row) => row.points > t.points).length + 1
    : 0;
  const records = playerSessionRecords(state, id);
  const gameRecords = playerGameRecords(state, id);
  const companions = playerTableCompanions(state, id);
  const companionRoles = playerCompanionRoles(state, id);
  return /* HTML */ `
    <div class="profile-navigation">
      ${back
        ? `<a href="${esc(back.href)}" class="profile-nav-back" data-profile-back aria-label="${esc(back.label)}" title="${esc(back.label)}"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m11 5-5 5 5 5M6 10h10" stroke-linecap="round" stroke-linejoin="round"/></svg></a>`
        : ''}
      ${state.playerId && state.playerId !== id
        ? '<a class="profile-nav-self" href="/profile"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><circle cx="10" cy="6" r="3"/><path d="M4 17v-1a6 6 0 0 1 12 0v1" stroke-linecap="round"/></svg>我的戰績</a>'
        : ''}
    </div>
    <section
      class="compact-profile"
      ${id === state.playerId ? 'data-editable-player' : ''}
      aria-label="${esc(p.name)}的戰績摘要"
    >
      <div class="compact-profile-heading">
        <div class="compact-profile-identity">
          ${p.avatarVersion
            ? `<button class="avatar player-photo-trigger" type="button" data-player-photo="${esc(p.id)}" aria-label="放大${esc(p.name)}的照片" aria-haspopup="dialog">${playerAvatarContent(p)}</button>`
            : `<span class="avatar" aria-hidden="true">${playerAvatarContent(p)}</span>`}
          <div class="compact-profile-name">
            <div>
              <h2>${esc(p.name)}</h2>
              <span class="profile-rank">${rank ? `#${rank}` : '—'}</span>
              ${id === state.playerId
                ? `<button type="button" class="profile-edit-button" data-edit-personal-profile aria-label="編輯個人資料" title="編輯個人資料">${pencilIcon}</button>`
                : ''}
            </div>
            ${p.title
              ? `<div class="profile-tag" title="${esc(p.title)}">${playerTitle(p)}</div>`
              : ''}
          </div>
        </div>
        <div class="compact-profile-total">
          <small>累積輸贏</small>
          <strong>${amount(t.points, false)}</strong>
        </div>
      </div>
      <p class="profile-zelle">
        Zelle：${id === state.playerId
          ? esc(formatZelle(p.zelle) || '尚未填寫')
          : zelleMarkup(p.zelle)}
      </p>
      <dl class="compact-profile-stats">
        <div>
          <dt>將數</dt>
          <dd>${number(t.rounds)}</dd>
        </div>
        <div>
          <dt>勝率</dt>
          <dd>${winPercentage(t)}</dd>
        </div>
        <div>
          <dt>平均每將</dt>
          <dd>${t.rounds ? amount(t.points / t.rounds, false) : '—'}</dd>
        </div>
      </dl>
      <div class="compact-profile-streak">
        <span>連勝紀錄（場/將）</span>
        <strong>
          ${currentStreakMarkup(playerCurrentStreak(state, id))} /
          ${currentStreakMarkup(playerCurrentStreak(state, id, 'game'))}
        </strong>
      </div>
    </section>
    <section class="profile-records" aria-label="最高紀錄">
      <h2>最高紀錄</h2>
      ${[
        ['將', gameRecords, true],
        ['場', records, false],
      ]
        .map(
          ([unit, group, perGame]) =>
            `<div class="profile-record-row"><span>${unit}</span>${[
              ['贏', group.win],
              ['輸', group.loss],
            ]
              .map(([label, record]) => {
                const note = (record?.note || '').trim().replace(/\s*[\r\n]+\s*/g, ' · ');
                const content = `<span class="profile-record-result"><span>${label}</span><strong>${record ? amount(perGame ? record.points / record.rounds : record.points, false) : '0'}</strong>${record ? '<svg class="profile-record-chevron" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 4 4 4-4 4" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}${record ? `<span class="profile-record-session">${esc(record.session.title || '日常牌局')}</span>` : ''}</span>${note ? `<small class="profile-record-note" title="${esc(note)}">${esc(note)}</small>` : ''}`;
                return record
                  ? `<a class="profile-record" data-record-kind="${label === '贏' ? 'win' : 'loss'}" href="/sessions/${encodeURIComponent(record.session.id)}" title="${esc(record.session.date)} · ${esc(record.session.title || '日常牌局')}" aria-label="單${unit}${label}，${esc(record.session.date)}，${esc(record.session.title || '日常牌局')}">${content}</a>`
                  : `<div class="profile-record" data-record-kind="${label === '贏' ? 'win' : 'loss'}">${content}</div>`;
              })
              .join('')}</div>`,
        )
        .join('')}
    </section>
    <div class="profile-companion-layout">
      <section class="profile-companions" aria-label="同桌紀錄">
        <h2>${state.playerId === id ? '我的同桌紀錄' : '同桌紀錄'}</h2>
        ${companionCategories
          .map(([key, label]) => {
            const record = companions[key];
            return `<div class="companion-row">
          <button type="button" class="companion-label companion-open" data-companion-category="${key}" data-companion-player="${esc(id)}" aria-haspopup="dialog" aria-label="查看${label}完整排行">${label}<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m6 4 4 4-4 4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
          ${record ? `<div class="companion-player">${playerLink(record.player, { avatar: true, showTitle: false })}</div><div class="companion-total">${key !== 'frequent' ? amount(record.points, false) : ''}</div><div class="companion-detail">${record.games} 將</div>` : '<span class="companion-empty">尚無紀錄</span>'}
        </div>`;
          })
          .join('')}
      </section>
      <details class="companion-roles" ${twoColumnSessions.matches ? 'open data-desktop-open' : ''}>
        <summary>
          ${state.playerId === id ? '我是' : esc(p.name) + '是'}誰的…
          <svg
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            aria-hidden="true"
          >
            <path d="m5 7 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </summary>
        ${companionCategories
          .map(
            ([key, label]) =>
              `<div class="companion-role-row"><span>${label}</span><div>${companionRolePreview(id, key, companionRoles[key])}</div></div>`,
          )
          .join('')}
      </details>
    </div>
    ${playerNoteCloud(state.sessions, id, { amount })}
    <div class="section-head">
      <h2>牌局歷史</h2>
      ${recordSortButton(`player:${id}`)}
    </div>
    ${history.length
      ? playerHistoryCards(history, id)
      : '<div class="empty">尚無已填寫的成績，填寫後即可查看統計。</div>'}
  `;
}
const colors = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
  'var(--chart-9)',
  'var(--chart-10)',
];
// Ten solid colors, then the same ten colors with round dotted lines.
const chartDash = (index) => (Math.floor(index / colors.length) % 2 ? '1 5' : 'none');
const chartPlayerStyle = { colors, dash: chartDash };
const eligibleChartPlayers = () => state.players.map(totals).filter((p) => p.count);
function openChartPlayerPicker(trigger) {
  const players = eligibleChartPlayers();
  const dialog = $('#modal');
  const viewport = window.visualViewport;
  const mobile = window.matchMedia('(max-width: 639px)');
  const position = () => {
    const anchor = trigger.getBoundingClientRect();
    const height = viewport?.height ?? window.innerHeight;
    const inset = window.innerHeight - height - (viewport?.offsetTop ?? 0);
    dialog.style.setProperty('--picker-height', `${Math.floor(height * 0.84)}px`);
    dialog.style.setProperty('--picker-inset', `${Math.max(0, inset)}px`);
    dialog.style.setProperty(
      '--picker-top',
      `${Math.max(8, Math.min(anchor.bottom + 6, height - 432))}px`,
    );
    dialog.style.setProperty(
      '--picker-left',
      `${Math.max(8, Math.min(anchor.left, window.innerWidth - 368))}px`,
    );
  };
  modal(chartPlayerPicker(players, chartPlayers, chartPlayerStyle));
  position();
  dialog.setAttribute('aria-labelledby', 'chart-picker-title');
  const picker = $('[data-chart-picker]');
  bindChartPlayerPicker(picker, players, chartPlayers, chartPlayerStyle, {
    cancel: dismissModal,
    apply(selection) {
      chartPlayers = selection;
      close();
      render();
      $('[data-open-chart-picker]')?.focus({ preventScroll: true });
    },
  });
  if (!mobile.matches) $('#chart-picker-search').focus({ preventScroll: true });
  viewport?.addEventListener('resize', position);
  viewport?.addEventListener('scroll', position);
  window.addEventListener('resize', position);
  dialog.addEventListener(
    'close',
    () => {
      viewport?.removeEventListener('resize', position);
      viewport?.removeEventListener('scroll', position);
      window.removeEventListener('resize', position);
      dialog.removeAttribute('aria-labelledby');
    },
    { once: true },
  );
}
function showChartPoint(target) {
  const playerId = target.dataset.player;
  const sessionId = target.dataset.chartPoint;
  if (!trendPointDetails(ranked(), playerId, sessionId)) return;
  if (chartSelection?.playerId === playerId && chartSelection.sessionId === sessionId) {
    closeChartPoint();
    return;
  }
  chartSelection = { playerId, sessionId };
  renderChartPoint(playerId, sessionId);
}

function closeChartPoint() {
  if (!chartSelection) return;
  const { playerId, sessionId } = chartSelection;
  chartSelection = null;
  renderChartPoint(playerId, sessionId);
}

function renderChartPoint(playerId, sessionId) {
  render();
  [...document.querySelectorAll('[data-chart-point]')]
    .find((point) => point.dataset.player === playerId && point.dataset.chartPoint === sessionId)
    ?.focus({ preventScroll: true });
}

function trend() {
  const players = eligibleChartPlayers();
  if (chartPlayerId !== state.playerId) {
    chartPlayers = new Set(state.playerId ? [state.playerId] : []);
    chartPlayerId = state.playerId;
    chartSelection = null;
  }
  const allSessions = ranked();
  const ranged = chartRangeData(allSessions, chartRange);
  const sessions = ranged.sessions;
  const timeline = trendTimeline(sessions);
  const selected = players.filter((p) => chartPlayers.has(p.id));
  const records = sortedRecords(
    sessions.filter((s) =>
      s.participants.some((p) => selected.some((player) => player.id === p.id)),
    ),
    'trend',
  );
  const detail =
    chartSelection &&
    chartPlayers.has(chartSelection.playerId) &&
    sessions.some((s) => s.id === chartSelection.sessionId)
      ? trendPointDetails(allSessions, chartSelection.playerId, chartSelection.sessionId)
      : null;
  if (!detail) chartSelection = null;
  const series = selected.map((p) => ({ p, values: ranged.values(p.id) }));
  const values = series.flatMap((s) => s.values),
    min = Math.min(0, ...values),
    max = Math.max(100, ...values),
    range = max - min || 100,
    x = timeline.x,
    y = (v) => 220 - ((v - min) * 180) / range;
  const lineLabels = series
    .filter(({ values }) => values.length)
    .map(({ p, values }) => ({ id: p.id, y: y(values.at(-1)) - 9 }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < lineLabels.length; i++) {
    lineLabels[i].y = Math.max(lineLabels[i].y, lineLabels[i - 1].y + 16);
  }
  for (let i = lineLabels.length - 1; i >= 0; i--) {
    lineLabels[i].y = Math.min(
      lineLabels[i].y,
      i === lineLabels.length - 1 ? 216 : lineLabels[i + 1].y - 16,
    );
  }
  const labelY = new Map(lineLabels.map((label) => [label.id, label.y]));
  return /* HTML */ `
    <section id="trend" aria-label="輸贏走勢">
      <div class="trend-content">
        ${chartPlayerSelector(players, chartPlayers, chartPlayerStyle)}
        ${players.length && selected.length && sessions.length
          ? /* HTML */ `
              <svg
                class="chart"
                viewBox="0 0 780 295"
                role="group"
                aria-label="所選玩家的累積輸贏走勢"
              >
                ${timeline.guides
                  .map(
                    (guide) =>
                      `<line class="time-guide" x1="${guide.x}" x2="${guide.x}" y1="40" y2="220" />`,
                  )
                  .join('')}
                <line
                  x1="55"
                  x2="745"
                  y1="${y(0)}"
                  y2="${y(0)}"
                  class="zero-line"
                  stroke-dasharray="4 4"
                />
                ${[...new Set([max, 0, min])]
                  .map(
                    (value) =>
                      `<text x="47" y="${y(value) + 4}" text-anchor="end" class="${value === 0 ? 'zero-label' : ''}">${number(value / 100)}</text>`,
                  )
                  .join('')}
                ${series
                  .map(({ p, values }) => {
                    const i = players.findIndex((v) => v.id === p.id);
                    return /* HTML */ `
                      <polyline
                        points="${values.map((v, n) => `${x(n)},${y(v)}`).join(' ')}"
                        fill="none"
                        stroke="${colors[i % colors.length]}"
                        stroke-width="2.5"
                        stroke-linecap="round"
                        stroke-dasharray="${chartDash(i)}"
                      />
                      ${values
                        .map((v, n) => {
                          const session = sessions[n];
                          const result = session.participants.find((r) => r.id === p.id);
                          if (!result) return '';
                          const label = `${p.name} · ${session.date} · 本局 ${points(result.points, false)} 點`;
                          return `<g class="chart-point" role="button" tabindex="0" data-chart-point="${esc(session.id)}" data-player="${esc(p.id)}" aria-pressed="${chartSelection?.sessionId === session.id && chartSelection?.playerId === p.id}" aria-label="${esc(label)}">
                          <title>${esc(label)}</title>
                          <circle class="point-target" cx="${x(n)}" cy="${y(v)}" r="11" fill="transparent" />
                          <circle class="point-dot" cx="${x(n)}" cy="${y(v)}" r="3" fill="${colors[i % colors.length]}" />
                        </g>`;
                        })
                        .join('')}
                      <text
                        x="${x(values.length - 1) - 6}"
                        y="${labelY.get(p.id)}"
                        text-anchor="end"
                      >
                        ${esc(p.name)}
                      </text>
                    `;
                  })
                  .join('')}
                ${detail
                  ? `<line class="chart-selection-line" x1="${x(sessions.findIndex((s) => s.id === detail.session.id))}" x2="${x(sessions.findIndex((s) => s.id === detail.session.id))}" y1="40" y2="220" />
                  <text class="chart-selection-date" x="${x(sessions.findIndex((s) => s.id === detail.session.id))}" y="24" text-anchor="middle">${detail.session.date}</text>`
                  : ''}
                <text class="chart-boundary-date" x="55" y="282">${sessions[0]?.date || ''}</text>
                ${timeline.guides
                  .map(
                    (guide) =>
                      `<text x="${guide.x}" y="260" text-anchor="middle">${guide.label}</text>`,
                  )
                  .join('')}
                <text class="chart-boundary-date" x="735" y="282" text-anchor="end">
                  ${sessions.at(-1)?.date || ''}
                </text>
              </svg>
              ${chartRangeControls(chartRange, chartRangePreset)}
              ${detail
                ? chartSessionDetails(detail.session, chartPlayers, chartSelection.playerId, {
                    amount,
                  })
                : ''}
              <div class="section-head">
                <h3>歷史牌局成績</h3>
                ${recordSortButton('trend')}
              </div>
              <div class="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th
                        aria-sort="${recordOrder.get('trend') === 'oldest'
                          ? 'ascending'
                          : 'descending'}"
                      >
                        牌局
                      </th>
                      ${selected
                        .map(
                          (p) => /* HTML */ `
                            <th>${playerLink(p)}</th>
                          `,
                        )
                        .join('')}
                    </tr>
                  </thead>
                  <tbody>
                    ${records
                      .map(
                        (s) => /* HTML */ `
                          <tr>
                            <td>
                              <a href="/sessions/${s.id}">
                                ${s.date}
                                <br />
                                ${esc(s.title || '日常牌局')}
                              </a>
                            </td>
                            ${selected
                              .map((p) => {
                                const result = s.participants.find((r) => r.id === p.id);
                                return `<td>${result ? amount(result.points, false) : '—'}</td>`;
                              })
                              .join('')}
                          </tr>
                        `,
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            `
          : /* HTML */ `
              <div class="empty">
                ${!players.length
                  ? '填寫第一筆成績後，就能查看輸贏走勢。'
                  : !selected.length
                    ? '請選擇想查看的玩家。'
                    : '所選日期範圍內沒有已填寫的成績。'}
              </div>
              ${chartRangeControls(chartRange, chartRangePreset)}
            `}
      </div>
    </section>
  `;
}
function installationPage() {
  return installGuide({
    back: history.state?.installSource || '/sessions',
    season: document.documentElement.dataset.season,
    installed: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
  });
}
function render() {
  if (!pageReady) return;
  const placeholder = $('#app .page-loading');
  const revealContent =
    placeholder && performance.now() - Number(placeholder.dataset.loadingStart) >= 420;
  const route = resolveRoute(location.pathname);
  const expandedProfileSections = ['.companion-roles', '.player-note-section'].filter(
    (selector) => $(selector)?.open && !$(selector).hasAttribute('data-desktop-open'),
  );
  const lobbyHistory = $('.session-history');
  if (lobbyHistory)
    lobbyHistoryExpanded =
      lobbyHistory.open &&
      lobbyHistory.querySelector('summary')?.getAttribute('aria-expanded') !== 'false';
  const content =
    route.page === 'install'
      ? installationPage()
      : route.page === 'sessions'
        ? announcementBanner(
            state.announcement,
            expandedAnnouncementId === state.announcement?.id ? null : dismissedAnnouncement.get(),
            { expanded: expandedAnnouncementId === state.announcement?.id },
          ) + home()
        : route.page === 'rankings' || route.page === 'profile'
          ? rankings()
          : route.page === 'payments'
            ? renderPayments(paymentView, state, {
                error: paymentError,
                view: location.hash.slice(1),
              })
            : route.page === 'session'
              ? sessionPage(route.id)
              : route.page === 'player'
                ? rankings(route.id)
                : '<h1>找不到頁面</h1><a class="back-button" href="/sessions">返回牌局大廳</a>';
  disposeChatFit();
  disposeQuoteCanvas();
  scoreRail.dispose();
  disposeAnnouncementScroll();
  renderMainContent(
    $('#app'),
    nav(route.page === 'player' ? null : route.section) +
      `<div class="page-content${revealContent ? ' is-revealing' : ''}">${content}</div>`,
  );
  for (const selector of expandedProfileSections) if ($(selector)) $(selector).open = true;
  if (route.page === 'sessions' && lobbyHistoryExpanded && $('.session-history'))
    $('.session-history').open = true;
  seasonalGreeting.sync();
  disposeQuoteCanvas = enableQuoteCanvas($('.player-note-section'));
  disposeChatFit = fitSessionChat($('.chat-thread'));
  disposeAnnouncementScroll = enableAnnouncementScroll($('.announcement-banner'));
  scoreRail = mountSessionScoreRail($('.session-game-overview'));
  document.title =
    route.page === 'install'
      ? '加入主畫面 · Pei了U來 麻將館'
      : `${route.section === 'profile' ? '個人戰績' : route.section === 'payments' ? '帳本' : route.section === 'rankings' ? '排行與走勢' : '牌局大廳'} · Pei了U來 麻將館`;
}
async function visitPage({ focusHeading = false } = {}) {
  const visit = ++pageVisit;
  subtabScroll.reset(location.pathname + location.search);
  if (location.pathname === '/rankings' && !location.hash)
    pageHistory.replaceState(history.state, '', '/rankings#total');
  const route = resolveRoute(location.pathname);
  if (route.page === 'sessions') seasonalGreeting.prepare();
  const visitPath = location.pathname + location.search;
  const lobbyHistory = $('.session-history');
  if (lobbyHistory)
    lobbyHistoryExpanded =
      lobbyHistory.open &&
      lobbyHistory.querySelector('summary')?.getAttribute('aria-expanded') !== 'false';
  pageLoading = true;
  pageReady = false;
  disposeChatFit();
  disposeQuoteCanvas();
  disposeQuoteCanvas = () => {};
  scoreRail.dispose();
  disposeAnnouncementScroll();
  disposeAnnouncementScroll = () => {};
  renderMainContent(
    $('#app'),
    nav(route.page === 'player' ? null : route.section) +
      (pageLoadingPlaceholder(
        route,
        location.hash,
        standaloneProfileView(route),
        performance.now(),
      ) || '<p class="empty" role="status">正在載入資料…</p>'),
  );
  if (route.page === 'install') {
    renderMainContent($('#app'), nav(null) + installationPage());
    document.title = '加入主畫面 · Pei了U來 麻將館';
  }
  scrollToPage();
  try {
    if (
      !(await refresh()) ||
      visit !== pageVisit ||
      visitPath !== location.pathname + location.search
    )
      return;
    const heading = $('#app h1');
    if (focusHeading && heading && !location.hash) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  } catch (error) {
    if (
      visit !== pageVisit ||
      visitPath !== location.pathname + location.search ||
      pageReady ||
      route.page === 'install'
    )
      return;
    renderMainContent(
      $('#app'),
      nav(route.page === 'player' ? null : route.section) +
        '<div class="empty" role="alert">暫時無法載入資料，請重新整理再試。</div>',
    );
    toast(error.message);
  } finally {
    if (visit === pageVisit) pageLoading = false;
  }
}
function navigate(destination, replace = false) {
  if (destination === '/rankings') destination = '/rankings#total';
  const source = location.pathname + location.search + location.hash;
  if (destination === source) return visitPage();
  const navigationState =
    destination === '/profile' ? {} : profileNavigationState(source, destination, history.state);
  pageHistory[replace ? 'replaceState' : 'pushState'](navigationState, '', destination);
  return visitPage({ focusHeading: true });
}

function restoreHistoryPage() {
  const restored = pageHistory.restore();
  if (!restored.changed && pageReady) {
    revalidateSessionPage();
    return;
  }
  subtabScroll.enter(location.pathname + location.search);
  // Native swipes change the URL before any app handler runs. Invalidate all
  // older loads before showing the target entry or starting revalidation.
  ++pageVisit;
  ++stateRequest;
  resumeRequest = null;
  pageLoading = false;
  close();
  const snapshot =
    restored.snapshot?.state?.playerId === state?.playerId &&
    restored.snapshot?.state?.admin === state?.admin
      ? restored.snapshot
      : null;
  if (snapshot) {
    disposeChatFit();
    disposeQuoteCanvas();
    scoreRail.dispose();
    disposeAnnouncementScroll();
    pageReady = true;
    paymentView = snapshot.paymentView;
    paymentError = snapshot.paymentError;
    renderMainContent($('#app'), snapshot.nodes);
    document.title = snapshot.title;
    if (snapshot.state !== state && !$('#app form[data-dirty="true"]')) render();
    else {
      seasonalGreeting.sync();
      disposeQuoteCanvas = enableQuoteCanvas($('.player-note-section'));
      disposeChatFit = fitSessionChat($('.chat-thread'));
      disposeAnnouncementScroll = enableAnnouncementScroll($('.announcement-banner'));
      scoreRail = mountSessionScoreRail($('.session-game-overview'));
    }
    pageHistory.restoreScroll(restored.scroll, () => {
      for (const { element, x, y } of snapshot.scrolls || [])
        if (element.isConnected) {
          element.scrollLeft = x;
          element.scrollTop = y;
        }
    });
    revalidateSessionPage();
  } else if (state) {
    pageReady = true;
    render();
    pageHistory.restoreScroll(restored.scroll);
    revalidateSessionPage();
  } else {
    void visitPage().then(() => pageHistory.restoreScroll(restored.scroll));
  }
}

function scrollToPage() {
  window.scrollTo(0, 0);
}
document.addEventListener('keydown', (event) => {
  const trigger = event.target.closest('[data-ranking-menu]');
  const option = event.target.closest('[data-ranking-metric-value]');
  if (trigger && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
    event.preventDefault();
    openRankingPicker();
    return;
  }
  if (
    option &&
    ['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
  ) {
    event.preventDefault();
    const options = [...$('.ranking-stat-options').querySelectorAll('[role="option"]')];
    const index = options.indexOf(document.activeElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? options.length - 1
          : (index + (['ArrowDown', 'ArrowRight'].includes(event.key) ? 1 : -1) + options.length) %
            options.length;
    options[next].focus({ preventScroll: true });
    return;
  }
  const point = event.target.closest('[data-chart-point]');
  if (point && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    showChartPoint(point);
    return;
  }
  const tab = event.target.closest('[data-ranking-view],[data-payment-view],[data-session-view]');
  if (!tab) return;
  const tabs = [...tab.closest('[role=tablist]').querySelectorAll('[role=tab]')];
  const index = tabs.indexOf(tab);
  const next =
    event.key === 'ArrowRight'
      ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft'
        ? (index + tabs.length - 1) % tabs.length
        : event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : null;
  if (next !== null) {
    event.preventDefault();
    tabs[next].click();
    tabs[next].focus({ preventScroll: true });
  }
});
enableLongPress($('.header-settings'), () => {
  if (pageReady) adminAccess();
});
$('.close').onclick = dismissModal;
enableLightDismiss($('#modal'), dismissModal);
enableLayerEscape($('#modal'), dismissModal);
enableInlineReveals(document);
enableScoreSignControls(document);
enableAutoGrowResultNotes(document);
enableGameSelectorScrolling(document);
enableFieldValidation(document);
enableHistoryDisclosure(document);
enableFloatingHistoryCollapse(document);
enableDialogScrollLock(document);
enableScrollSnowDimming(document);
enableNewYearFireworksBounds(document);
enableTabIndicators(document);
$('#modal').addEventListener('cancel', (event) => {
  // File inputs bubble their own cancel event through the dialog.
  if (event.target !== event.currentTarget) return;
  event.preventDefault();
  dismissModal();
});
$('#modal').addEventListener('close', () => {
  if (!$('#modal').open) popupLayers.nativeClosed();
  pillToast.sync();
});
function adminAccess() {
  if (state.admin) {
    modal(
      '<h2>管理員模式</h2><div class="admin-menu-actions"><button type="button" id="manage-announcements">管理公告</button><form id="admin-logout-form"><button class="primary" type="submit">退出管理員模式</button></form></div>',
    );
    $('#manage-announcements').onclick = announcementAdminModal;
    bindForm('#admin-logout-form', () => api('admin/logout', {}), '已退出管理員模式。');
    return;
  }
  modal(
    '<h2>管理員登入</h2><p class="muted">管理員模式僅授權這個瀏覽器，有效期為 30 天。切換玩家不影響權限。</p><form id="admin-form"><label for="password">管理員密碼</label><input id="password" name="password" type="password" autocomplete="current-password" required><button class="primary">登入</button></form>',
  );
  bindForm(
    '#admin-form',
    (data) => api('admin/login', { password: data.get('password') }),
    '已登入管理員模式。',
    adminAccess,
  );
}
function showAnnouncement(expand = false) {
  const announcement = state.announcement;
  if (!announcement) return;
  const previousHeight = $('.announcement-banner')?.getBoundingClientRect().height;
  expandedAnnouncementId =
    expand || expandedAnnouncementId !== announcement.id ? announcement.id : null;
  render();
  revealResize($('.announcement-banner'), previousHeight);
  $('.announcement-open')?.focus({ preventScroll: true });
}
function mutateAnnouncement(path, payload) {
  return api(path, payload);
}
function announcementAdminModal() {
  if (!state.admin) return;
  const current = state.announcement;
  modal(
    `<h2>管理公告</h2>${current ? announcementMessage(current.message) : '<p class="subtle">目前沒有公告。</p>'}<div class="announcement-admin-actions">${current ? '<button type="button" id="edit-announcement">編輯公告</button>' : ''}<button type="button" id="new-announcement">發布新公告</button>${current ? '<button type="button" id="remove-announcement" class="danger-text">移除公告</button>' : ''}</div>`,
  );
  $('#new-announcement').onclick = () => announcementEditor();
  if (!current) return;
  $('#edit-announcement').onclick = () =>
    announcementEditor({ id: current.id, version: current.version, message: current.message });
  $('#remove-announcement').onclick = () => {
    modal(
      `<h2>移除目前公告？</h2><p>所有玩家將不再看到這則公告。</p><form id="remove-announcement-form">${confirmationActions('移除公告', { danger: true })}</form>`,
    );
    bindForm(
      '#remove-announcement-form',
      () => mutateAnnouncement(`announcements/${current.id}/remove`, { version: current.version }),
      '公告已移除。',
    );
  };
}
function announcementEditor(draft = null) {
  if (!state.admin) return;
  draft ||= {
    message: '',
    sendPush: false,
    previousId: state.announcement?.id || null,
    previousVersion: state.announcement?.version || 0,
  };
  modal(
    `<h2>${draft.id ? '編輯公告' : '發布公告'}</h2><form id="announcement-editor" novalidate><label for="announcement-message">訊息</label><textarea id="announcement-message" name="message" rows="4" maxlength="500" required placeholder="說點什麼吧…" aria-describedby="announcement-feedback">${esc(draft.message)}</textarea><p class="subtle announcement-format-help">支援 Markdown：**粗體**、清單、[安裝教學](/install)。連結會另開分頁。</p><p id="announcement-feedback" class="field-warning" role="alert" hidden></p>${draft.id ? '' : `<label class="checkbox-label"><input type="checkbox" name="sendPush" ${draft.sendPush ? 'checked' : ''} ${state.pushAvailable ? '' : 'disabled'}>同時發送推播${state.pushAvailable ? '' : '（目前無法使用）'}</label>`}${confirmationActions(draft.id ? '儲存修改' : '預覽')}</form>`,
  );
  const input = $('#announcement-message'),
    feedback = $('#announcement-feedback');
  input.oninput = () => setFieldWarning(input, feedback, '');
  const form = $('#announcement-editor');
  form.addEventListener('submit', (event) => {
    const message = input.value.trim();
    if (!message || message.length > 500) {
      event.preventDefault();
      event.stopImmediatePropagation();
      setFieldWarning(input, feedback, '請填寫公告（最多 500 字）。');
      input.focus();
    }
  });
  if (draft.id) {
    bindForm(
      '#announcement-editor',
      (data) =>
        mutateAnnouncement(`announcements/${draft.id}/update`, {
          message: data.get('message').trim(),
          version: draft.version,
        }),
      '公告已更新。',
    );
  } else {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      announcementPreview({
        ...draft,
        message: input.value.trim(),
        sendPush: Boolean(form.elements.sendPush?.checked),
      });
    });
  }
}
function announcementPreview(draft) {
  if (draft.id) return announcementEditor(draft);
  const title = draft.sendPush
    ? '發布公告並通知玩家？'
    : draft.previousId
      ? '取代目前的公告？'
      : '發布這則公告？';
  const action = draft.sendPush ? '發布並推播' : draft.previousId ? '取代並發布' : '發布公告';
  modal(`<h2>${title}</h2>${announcementMessage(draft.message)}
    <p>${draft.previousId ? '新公告將取代目前公告，所有玩家都會看到。' : '所有玩家都會看到這則公告。'}</p>
    ${draft.sendPush ? '<p class="warning">將向已開啟公告推播的玩家發送通知。</p>' : ''}
    <form id="publish-announcement-form">${confirmationActions(action, { cancel: '返回編輯' })}</form>`);
  bindForm(
    '#publish-announcement-form',
    () =>
      mutateAnnouncement('announcements', {
        message: draft.message,
        sendPush: draft.sendPush,
        previousId: draft.previousId,
        previousVersion: draft.previousVersion,
      }),
    '公告已發布。',
  );
}
document.addEventListener('focusout', (e) => {
  if (e.target.matches('input[name="zelle"]')) e.target.value = formatZelle(e.target.value);
});
document.addEventListener('change', (e) => {
  if (e.target.matches('[data-chart-date]')) {
    const range = {
      from: $('[data-chart-date="from"]').value,
      to: $('[data-chart-date="to"]').value,
    };
    try {
      validateChartRange(range);
      chartRange = range;
      chartRangePreset = null;
      chartSelection = null;
      const field = e.target.dataset.chartDate;
      render();
      $(`[data-chart-date="${field}"]`).focus({ preventScroll: true });
    } catch (error) {
      const warning = $('[data-chart-range-warning]');
      warning.textContent = error.message;
      warning.hidden = false;
    }
    return;
  }
});
document.addEventListener('click', async (e) => {
  if (e.target.closest('[data-dismiss-modal]')) {
    dismissModal();
    return;
  }
  if (e.target.closest('[data-open-settings]')) {
    if (pageReady) currentProfileModal();
    return;
  }
  if (e.target.closest('[data-edit-personal-profile]')) {
    if (pageReady) editProfileModal();
    return;
  }
  if (e.target.closest('[data-install-settings]')) {
    try {
      if (!state) await refresh();
      currentProfileModal();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  const installHelp = e.target.closest('[data-install-help]');
  if (installHelp && e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
    e.preventDefault();
    if (location.pathname === '/install') {
      close();
      return;
    }
    const context = {
      installSource: location.pathname + location.search + location.hash,
      installSettings: true,
      installParentState: history.state,
    };
    close();
    pageHistory.pushState(context, '', '/install');
    await visitPage({ focusHeading: true });
    return;
  }
  if (e.target.closest('[data-install-back]') && history.state?.installSettings) {
    e.preventDefault();
    const context = history.state;
    pageHistory.replaceState(context.installParentState, '', context.installSource);
    await visitPage();
    currentProfileModal();
    return;
  }

  const announcementDismiss = e.target.closest('[data-announcement-dismiss]');
  if (announcementDismiss) {
    dismissedAnnouncement.dismiss(announcementDismiss.dataset.announcementDismiss);
    expandedAnnouncementId = null;
    if ($('#modal').open) close();
    render();
    return;
  }
  if (e.target.closest('[data-announcement-open]')) {
    showAnnouncement();
    return;
  }

  if (twoColumnSessions.matches && e.target.closest('.companion-roles > summary')) {
    e.preventDefault();
    return;
  }
  const companionCategory = e.target.closest('[data-companion-category]');
  if (companionCategory) {
    openCompanionRankings(
      companionCategory.dataset.companionPlayer,
      companionCategory.dataset.companionCategory,
      $('#modal').open,
      companionCategory.dataset.companionReverse === 'true',
    );
    return;
  }
  if (e.target.closest('[data-ranking-menu]')) {
    openRankingPicker();
    return;
  }
  const metricOption = e.target.closest('[data-ranking-metric-value]');
  if (metricOption) {
    close();
    pageHistory.pushState({}, '', `/rankings#${metricOption.dataset.rankingMetricValue}`);
    render();
    $('#ranking-metric').focus({ preventScroll: true });
    return;
  }

  if (e.target.closest('[data-stats-profile]')) {
    profileModal();
    return;
  }
  const photoTrigger = e.target.closest('[data-player-photo]');
  if (photoTrigger) {
    const player = state.players.find((p) => p.id === photoTrigger.dataset.playerPhoto);
    if (!player?.avatarVersion) return;
    const dialog = $('#modal');
    modal(/* HTML */ `
      <div class="player-photo-preview">
        <h2 id="player-photo-title">${esc(player.name)}的照片</h2>
        ${playerAvatarContent(player)}
      </div>
    `);
    dialog.setAttribute('aria-labelledby', 'player-photo-title');
    dialog.addEventListener('close', () => dialog.removeAttribute('aria-labelledby'), {
      once: true,
    });
    return;
  }
  if (e.target.closest('[data-chart-details-close]')) {
    closeChartPoint();
    return;
  }
  const pickerTrigger = e.target.closest('[data-open-chart-picker]');
  if (pickerTrigger) {
    openChartPlayerPicker(pickerTrigger);
    return;
  }
  const chartPreset = e.target.closest('[data-chart-preset]');
  if (chartPreset) {
    chartRangePreset = chartPreset.dataset.chartPreset;
    chartRange = presetChartRange(chartRangePreset, ranked());
    chartSelection = null;
    render();
    $(`[data-chart-preset="${chartRangePreset}"]`).focus({ preventScroll: true });
    return;
  }
  const expandChartResults = e.target.closest('[data-chart-expand]');
  if (expandChartResults) {
    toggleChartResults(expandChartResults);
    return;
  }
  const sessionTab = e.target.closest('[data-session-view]');
  if (sessionTab) {
    const view = sessionTab.dataset.sessionView;
    subtabScroll.switchTo(selectedSubtab(), view, () => {
      selectSessionView(document, view);
      pageHistory.replaceState(history.state, '', location.pathname + location.search + '#' + view);
    });
    return;
  }
  const scoresToggle = e.target.closest('[data-session-scores-toggle]');
  if (scoresToggle) {
    const id = scoresToggle.dataset.sessionScoresToggle;
    const session = state.sessions.find((s) => s.id === id);
    if (!session) return;
    const previous = sessionScoreViews.get(id) || { expanded: false, page: 0 };
    const view = { ...previous, expanded: scoresToggle.dataset.scoresMode === 'games' };
    if (view.expanded === previous.expanded) return;
    sessionScoreViews.set(id, view);
    scoreRail.toggle(view.expanded);
    return;
  }
  const gamePage = e.target.closest('[data-session-game-page]');
  if (gamePage) {
    const session = state.sessions.find((s) => s.id === gamePage.dataset.gameSession);
    if (!session) return;
    const page = sessionGameWindow(session, Number(gamePage.dataset.sessionGamePage)).page;
    sessionScoreViews.set(session.id, { expanded: true, page });
    scoreRail.dispose();
    $('#session-panel-games .session-game-overview').outerHTML = sessionGamesOverview(
      session,
      state,
      { amount, page, expanded: true },
    );
    scoreRail = mountSessionScoreRail($('.session-game-overview'));
    $('#session-panel-games .session-game-navigation button:not(:disabled)')?.focus({
      preventScroll: true,
    });
    return;
  }
  const cancelScore = e.target.closest('[data-cancel-score]');
  if (cancelScore) {
    const editor = $('#my-score-editor');
    closeScoreEditor(editor);
    return;
  }
  const copyZelle = e.target.closest('[data-copy-zelle]');
  if (copyZelle) {
    if (copyZelle.matches('.zelle-copy.is-copied')) {
      confirmZelleCopy(copyZelle);
      return;
    }
    const contact = copyZelle.closest('.zelle-contact') || copyZelle;
    if (copyZelle.disabled || pendingZelleCopies.has(contact)) return;
    pendingZelleCopies.add(contact);
    try {
      await navigator.clipboard.writeText(copyZelle.dataset.copyZelle);
      toast(`已複製：${copyZelle.dataset.copyZelle}`);
      confirmZelleCopy(copyZelle);
    } catch {
      toast('複製失敗，請手動複製 Zelle 資料。');
    } finally {
      pendingZelleCopies.delete(contact);
    }
    return;
  }
  const historyOption = e.target.closest('[data-history-sort]');
  if (historyOption) {
    recordOrder.set(historyOption.dataset.recordKey, historyOption.dataset.historySort);
    close();
    render();
    return;
  }
  const sortButton = e.target.closest('[data-record-sort]');
  if (sortButton) {
    const key = sortButton.dataset.recordSort;
    if (key.startsWith('player:')) {
      const selected = recordOrder.get(key) || 'newest';
      modal(
        `<section class="ranking-stat-picker"><div class="ranking-sheet-handle" aria-hidden="true"></div><h2>牌局歷史排序</h2><div class="ranking-stat-options">${profileHistorySorts.map(([value, label]) => `<button type="button" class="ranking-metric-option" data-history-sort="${value}" data-record-key="${esc(key)}" aria-pressed="${selected === value}">${label}${selected === value ? ' ✓' : ''}</button>`).join('')}</div></section>`,
      );
      return;
    }
    recordOrder.set(key, recordOrder.get(key) === 'oldest' ? 'newest' : 'oldest');
    render();
    [...document.querySelectorAll('[data-record-sort]')]
      .find((button) => button.dataset.recordSort === key)
      ?.focus({ preventScroll: true });
    return;
  }
  const chartPoint = e.target.closest('[data-chart-point]');
  if (chartPoint) {
    showChartPoint(chartPoint);
    return;
  }
  const paymentContactToggle = e.target.closest('[data-payment-contact-toggle]');
  if (paymentContactToggle) {
    const contact = document.getElementById(paymentContactToggle.getAttribute('aria-controls'));
    if (contact) {
      const opening = contact.hidden;
      document.querySelectorAll('[data-payment-contact-toggle]').forEach((toggle) => {
        const other = document.getElementById(toggle.getAttribute('aria-controls'));
        if (other) other.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
      });
      contact.hidden = !opening;
      paymentContactToggle.setAttribute('aria-expanded', String(!contact.hidden));
    }
    return;
  }
  const paymentAction = e.target.closest('[data-action]');
  if (
    paymentAction &&
    [
      'refresh-payments',
      'payment-profile',
      'mark-payment',
      'remind-payment',
      'void-payment',
      'record-payment',
    ].includes(paymentAction.dataset.action)
  ) {
    const action = paymentAction.dataset.action;
    if (action === 'payment-profile') {
      editProfileModal();
      return;
    }
    if (action === 'refresh-payments') {
      await refresh();
      return;
    }
    if (!paymentView) return;
    const revision = paymentView.revision;
    const players = new Map(paymentView.players.map((p) => [p.id, p]));
    if (action === 'remind-payment') {
      const transfer = paymentView.transfers.find(
        (p) => p.payerId === paymentAction.dataset.payer && p.payeeId === state.playerId,
      );
      if (!transfer) return;
      const playerId = state.playerId;
      const key = `${transfer.payerId}:${transfer.payeeId}`;
      if (reminderRequests.has(key)) return;
      reminderRequests.add(key);
      const finishPending = pendingControl(paymentAction);
      try {
        await api('payments/remind', { ...transfer, revision, playerId });
        await refresh();
        toast(
          `已提醒 ${players.get(transfer.payerId)?.name || '付款人'} 結清 ${paymentMoney(transfer.amountMicros)}`,
        );
      } catch (error) {
        toast(error.message);
      } finally {
        reminderRequests.delete(key);
        finishPending();
      }
      return;
    }
    if (action === 'record-payment') {
      if (!state.admin) return;
      const options = paymentView.players
        .slice()
        .sort(comparePlayerNames)
        .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
        .join('');
      const requestId = crypto.randomUUID();
      modal(`<h2>紀錄付款</h2>
        <p>記錄已實際轉出的款項。不影響牌局成績。</p>
        <form id="record-payment-form">
          <label for="record-payer">付款人</label>
          <div class="payment-select-field"><select id="record-payer" name="payerId" required><option value="">請選擇</option>${options}</select><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 7 5 5 5-5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
          <label for="record-payee">收款人</label>
          <div class="payment-select-field"><select id="record-payee" name="payeeId" data-different-from="record-payer" required><option value="">請選擇</option>${options}</select><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="m5 7 5 5 5-5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
          <label for="record-amount">已付金額（USD）</label>
          <input id="record-amount" data-positive-amount data-payment-amount type="text" name="amount" inputmode="numeric" enterkeyhint="done" autocomplete="off" spellcheck="false" value="0.00" required />
          ${confirmationActions('確認紀錄付款')}
        </form>`);
      enableCentsInput($('#record-amount'));
      bindForm(
        '#record-payment-form',
        async (data) => {
          const amount = data.get('amount').trim();
          if (!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(amount))
            throw new Error('請輸入有效美元金額（最多兩位小數）。');
          const [whole, fraction = ''] = amount.split('.');
          const amountMicros = (
            BigInt(whole) * 1000000n +
            BigInt(fraction.padEnd(2, '0')) * 10000n
          ).toString();
          if (BigInt(amountMicros) < MIN_PAYMENT_MICROS) throw new Error('每筆付款至少需 $1.00。');
          await api('payments/record', {
            payerId: data.get('payerId'),
            payeeId: data.get('payeeId'),
            amountMicros,
            revision,
            requestId,
          });
        },
        '已記錄付款，待付款項已重新計算。',
      );
      return;
    }
    let payload, endpoint;
    if (action === 'mark-payment') {
      const transfer = paymentView.transfers.find(
        (p) =>
          p.payerId === paymentAction.dataset.payer && p.payeeId === paymentAction.dataset.payee,
      );
      if (
        !transfer ||
        (!state.admin && transfer.payerId !== state.playerId && transfer.payeeId !== state.playerId)
      )
        return;
      payload = { ...transfer, revision, requestId: crypto.randomUUID() };
      endpoint = 'payments/mark';
      modal(/* HTML */ `
        <h2>確認結清</h2>
        <p>將此筆款項標記為已結清。</p>
        <div class="balance">
          <div class="payment-confirm-summary">
            <span>
              ${esc(players.get(transfer.payerId)?.name)} →
              ${esc(players.get(transfer.payeeId)?.name)}
            </span>
            <div class="payment-confirm-values">
              <strong data-payment-confirm-amount>${paymentMoney(transfer.amountMicros)}</strong>
              <label class="payment-amount-editor" hidden>
                <span>$</span>
                <input
                  type="text"
                  name="actualAmount"
                  data-positive-amount
                  data-payment-amount
                  form="payment-confirm"
                  inputmode="numeric"
                  enterkeyhint="done"
                  autocomplete="off"
                  spellcheck="false"
                  aria-label="實際結清金額（USD）"
                  value="${paymentMoney(transfer.amountMicros).replace(/[$,]/g, '')}"
                  disabled
                />
              </label>
              <button type="button" class="payment-edit-amount" data-payment-edit-amount>
                修改金額
              </button>
            </div>
          </div>
          <div class="payment-contact">
            <div class="profile-zelle">
              ${esc(players.get(transfer.payeeId)?.name)}
              ${zelleMarkup(players.get(transfer.payeeId)?.zelle, '尚未填寫 Zelle')}
            </div>
          </div>
        </div>
        <form id="payment-confirm">${confirmationActions('確認結清')}</form>
      `);
      const amountEntry = enableCentsInput($('.payment-amount-editor input'));
      $('[data-payment-edit-amount]').onclick = () => {
        const editor = $('.payment-amount-editor');
        const editing = editor.hidden;
        editor.hidden = !editing;
        $('[data-payment-confirm-amount]').hidden = editing;
        $('[data-payment-edit-amount]').textContent = editing ? '取消修改' : '修改金額';
        const input = editor.querySelector('input');
        input.disabled = !editing;
        if (editing) {
          amountEntry.reset();
          input.focus();
        } else {
          amountEntry.reset();
          delete payload.actualAmountMicros;
        }
      };
    } else {
      if (!state.admin) return;
      const record = paymentView.records.find((p) => p.id === paymentAction.dataset.payment);
      if (!record) return;
      endpoint = 'payments/void';
      payload = { paymentId: record.id, revision };
      modal(/* HTML */ `
        <h2>撤銷這筆付款紀錄？</h2>
        <p>撤銷後，這筆款項將重新列為待結。</p>
        <div class="balance">
          <div class="payment-confirm-summary">
            <span>
              ${esc(players.get(record.payer_id)?.name)} →
              ${esc(players.get(record.payee_id)?.name)}
            </span>
            <strong>${paymentMoney(record.amount_micros)}</strong>
          </div>
        </div>
        <form id="payment-confirm">${confirmationActions('確認撤銷紀錄', { danger: true })}</form>
      `);
    }
    bindForm(
      '#payment-confirm',
      async (data) => {
        if (action === 'mark-payment' && data.has('actualAmount')) {
          const amount = data.get('actualAmount').trim();
          const suggested = paymentMoney(payload.amountMicros).replace(/[$,]/g, '');
          if (amount !== suggested) {
            if (!/^(0|[1-9]\d{0,11})(\.\d{1,2})?$/.test(amount))
              throw new Error('請輸入有效美元金額（最多兩位小數）。');
            const [whole, fraction = ''] = amount.split('.');
            const micros = BigInt(whole) * 1000000n + BigInt(fraction.padEnd(2, '0')) * 10000n;
            if (micros < MIN_PAYMENT_MICROS) throw new Error('每筆付款至少需 $1.00。');
            payload.actualAmountMicros = micros.toString();
          } else delete payload.actualAmountMicros;
        }
        await api(endpoint, payload);
      },
      action === 'mark-payment' ? '已標記付款。' : '已撤銷付款標記。',
    );
    return;
  }
  const paymentTab = e.target.closest('[data-payment-view]');
  if (paymentTab) {
    const view = paymentTab.dataset.paymentView;
    if (paymentTab.getAttribute('aria-selected') !== 'true') {
      subtabScroll.switchTo(selectedSubtab(), view, () => {
        pageHistory.pushState({}, '', `/payments#${view}`);
        render();
        $(`#payment-tab-${view}`).focus({ preventScroll: true });
      });
    }
    return;
  }
  if (e.target.closest('[data-ranking-direction]')) {
    const { metric, direction } = rankingSortFromHash(location.hash);
    const suffix = direction === 'descending' ? ':asc' : '';
    pageHistory.pushState({}, '', `/rankings#${metric}${suffix}`);
    render();
    $('[data-ranking-direction]').focus({ preventScroll: true });
    return;
  }
  const rankingTab = e.target.closest('[data-ranking-view]');
  if (rankingTab) {
    const view = rankingTab.dataset.rankingView;
    if (view === 'profile' || rankingTab.getAttribute('aria-selected') !== 'true') {
      subtabScroll.switchTo(selectedSubtab(), view, () => {
        const destination = `/rankings#${view}`;
        pageHistory.pushState({}, '', destination);
        render();
        $(`#ranking-tab-${view}`).focus({ preventScroll: true });
      });
    }
    return;
  }
  const link = e.target.closest('a[href]');
  if (
    link &&
    !e.defaultPrevented &&
    e.button === 0 &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.shiftKey &&
    !e.altKey &&
    !link.hasAttribute('download') &&
    (!link.target || link.target === '_self')
  ) {
    const url = new URL(link.href);
    if (url.origin === location.origin && isAppPath(url.pathname)) {
      e.preventDefault();
      if (link.closest('.companion-picker')) close();
      navigate(url.pathname + url.search + url.hash);
      return;
    }
  }
  const select = e.target.closest('[data-select]');
  if (select) {
    const player = state.players.find((p) => p.id === select.dataset.select);
    if (!player) return;
    await switchPlayer(player.id);
    return;
  }
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const { action, id, player } = b.dataset,
    s = state.sessions.find((s) => s.id === id);
  let finishActionPending = () => {};
  try {
    if (['add-player', 'pick-edit-result', 'pick-remove-player'].includes(action)) {
      const picker = sessionAdminPlayerPicker(s, state, action.replace(/^pick-/, ''));
      if (picker) {
        modal(picker);
        if (action === 'add-player') {
          const search = $('#session-player-search');
          const update = () => {
            $('#session-player-choices').innerHTML = sessionAdminPlayerChoices(
              s,
              state,
              search.value,
            );
          };
          search.addEventListener('input', update);
          $('#session-player-search-form').onsubmit = (event) => {
            event.preventDefault();
            update();
          };
        }
      }
      return;
    }
    if (action === 'add-selected-player' || action === 'create-session-player') {
      if (!state.admin || s.status !== 'active') return;
      finishActionPending = pendingControl(b);
      await api(`sessions/${id}/add-player`, {
        ...(action === 'create-session-player' ? { name: b.dataset.name } : { playerId: player }),
        version: s.version,
      });
      close();
      await refresh();
      toast(action === 'create-session-player' ? '已建立玩家並加入牌局。' : '已加入玩家。');
      return;
    }
    if (action === 'add-game') {
      if (!state.admin || s.status !== 'active' || b.disabled) return;
      finishActionPending = pendingControl(b);
      await api(`sessions/${id}/settings`, {
        version: s.version,
        totalRounds: s.total_rounds + 1,
      });
      await refresh();
      toast('總將數已增加 1 將。');
    }
    if (action === 'settings') {
      if (!state.admin) return;
      modal(sessionSettingsPanel(s, state));
    }
    if (action === 'edit-result') {
      if (sessionPhase(s) !== 'active') return;
      const participant = s.participants.find((p) => p.id === player);
      if (!participant || (!state.admin && participant.id !== state.playerId)) return;
      if (
        player === state.playerId &&
        !b.closest('.session-admin-player-picker') &&
        selectSessionView(document, 'mine')
      ) {
        pageHistory.replaceState(history.state, '', location.pathname + location.search + '#mine');
        return;
      }
      if (s.recording_mode === 'ranges') resultLedgerModal(id, player);
      else modal(`<h2>編輯${esc(participant.name)}的成績</h2>${resultForm(s, participant)}`);
    }
    if (action === 'range-edit') {
      if (sessionPhase(s) !== 'active') return;
      const participant = s.participants.find((p) => p.id === player);
      if (!participant || (!state.admin && participant.id !== state.playerId)) return;
      const entry = participant.entries?.find((entry) => entry.id === b.dataset.entry);
      const draft = entry
        ? { ...participant, ...entry, id: participant.id, entry_id: entry.id }
        : nextGameEntry(s, participant);
      const inlineEditor =
        player === state.playerId && !$('#modal').open ? $('#my-score-editor') : null;
      if (inlineEditor) {
        if (
          entry &&
          inlineEditor.querySelector('form[data-dirty="true"]') &&
          !window.confirm('尚有未儲存的內容，確定要放棄並切換紀錄？')
        )
          return;
        openScoreEditor(inlineEditor, b, inlineScoreForm(s, draft, { entry }));
        return;
      }
      modal(
        `<h2>${entry ? '編輯' : '新增'}${esc(participant.name)}的成績</h2>${resultForm(s, draft)}`,
      );
    }
    if (action === 'delete-range-result') {
      const participant = s.participants.find((p) => p.id === player);
      if (!participant || (!state.admin && participant.id !== state.playerId)) return;
      const entry = participant.entries?.find((entry) => entry.id === b.dataset.entry);
      if (!entry) return;
      const resultRow = b.closest('[data-result-row]');
      modal(
        `<h2>刪除${gameRangeLabel(entry)}成績？</h2><p>${esc(participant.name)} 的這筆成績與心得將移除，其他紀錄保留。</p><form id="delete-range-form">${confirmationActions('刪除成績', { danger: true })}</form>`,
      );
      bindForm(
        '#delete-range-form',
        async () => {
          await api(`sessions/${id}/delete-range-result`, {
            playerId: player,
            entryId: entry.id,
            version: participant.result_version,
          });
          close();
          // Restore the page's scroll position after closing the confirmation
          // before animating the saved row in the page underneath it.
          await new Promise(requestAnimationFrame);
          await removeScoreRow(resultRow);
        },
        '已儲存。',
        () => {
          if (player === state.playerId && participant.entries.length === 1)
            expandInitialScoreEditor(document);
        },
      );
    }
    if (action === 'create') {
      modal(/* HTML */ `
        <h2>建立牌局</h2>
        <form id="create-form">
          <div class="session-schedule-fields">
            <div>
              <label for="date">牌局日期 *</label>
              <input id="date" type="date" name="date" required />
            </div>
            <div>
              <label for="create-time">開始時間（選填）</label>
              <input id="create-time" type="time" name="startTime" step="60" />
            </div>
          </div>
          <p class="subtle">洛杉磯時間；未填時間預設為當天 08:00，此前可預先加入。</p>
          <div>
            <label for="title">標題（選填）</label>
            <input id="title" name="title" maxlength="100" placeholder="例如：週末好友局" />
          </div>
          <div class="create-total-field">${sessionGameCountField('total')}</div>
          ${scoringFields({}, 'create')}
          <p class="subtle">金額 = 淨輸贏 × 倍率（美元）。牌局中可直接調整。</p>
          <button class="primary">建立牌局</button>
        </form>
      `);
      $('#date').value = pacificDate();
      bindForm('#create-form', (f) =>
        api('sessions', {
          date: f.get('date'),
          startTime: f.get('startTime') || null,
          title: f.get('title'),
          totalRounds: Number(f.get('total')),
          base: f.get('base'),
          tai: f.get('tai'),
          multiplier: f.get('multiplier'),
        }),
      );
    }
    if (action === 'join') {
      if (!state.playerId) {
        profileModal();
        return;
      }
      finishActionPending = pendingControl(b);
      await api(`sessions/${id}/join`, {});
      await refresh();
      toast('已加入牌局。');
    }
    if (action === 'remove-player') {
      const participant = s.participants.find((p) => p.id === player);
      if (!state.admin || !participant) return;
      const hasResults = participant.points != null || Boolean(participant.entries?.length);
      if (!hasResults) {
        finishActionPending = pendingControl(b);
        await removeSessionMember(s, player, { onlyEmpty: true });
        return;
      }
      modal(`<h2>移除「${esc(participant.name)}」？</h2>
        <p>${esc(participant.name)} 將從「${esc(s.title || '日常牌局')}」移除。</p>
        <p>此玩家的成績與心得也會一併移除。</p>
        <form id="remove-player-form">${confirmationActions('確認移除', { danger: true })}</form>`);
      bindForm(
        '#remove-player-form',
        () =>
          api(`sessions/${id}/remove-player`, {
            playerId: player,
            version: s.version,
            revision: s.revision,
          }),
        '已移除玩家。',
      );
    }
    if (action === 'leave') {
      finishActionPending = pendingControl(b);
      await removeSessionMember(s, state.playerId, { leaving: true });
    }
    if (action === 'delete') {
      modal(`<h2>刪除「${esc(s.title || '日常牌局')}」？</h2>
        <p>${
          sessionPhase(s) === 'future'
            ? '此牌局及報名名單將移除。'
            : '此牌局將不再顯示，成績也不再計入排行與帳本。'
        }</p>
        <form id="delete-form">${confirmationActions('刪除牌局', { danger: true })}</form>`);
      bindForm('#delete-form', async () => {
        await api(`sessions/${id}/delete`, { version: s.version, revision: s.revision });
        pageHistory.replaceState({}, '', '/sessions');
      });
    }
    if (action === 'settle' || action === 'reopen') {
      if (
        !state.admin ||
        (action === 'settle' && (s.status !== 'active' || sessionPhase(s) !== 'active')) ||
        (action === 'reopen' && s.status !== 'settled')
      )
        return;
      const balance = s.participants.reduce((sum, p) => sum + (p.points ?? 0), 0);
      const rounds = s.participants.reduce((sum, p) => sum + (p.rounds ?? 0), 0);
      const unbalanced = action === 'settle' && balance !== 0;
      if (unbalanced) {
        close();
        let warning = b
          .closest('.session-card,.history-card,.session-detail-card')
          ?.querySelector('.session-balance-warning');
        if (!warning && location.pathname !== `/sessions/${id}`) {
          await navigate(`/sessions/${id}#games`);
          warning = $('.session-detail-card .session-balance-warning');
        }
        if (warning) {
          warning.scrollIntoView({ block: 'center', behavior: 'instant' });
          warning.tabIndex = -1;
          warning.focus({ preventScroll: true });
        } else toast('成績合計須為 0 點才能結算。');
        return;
      }
      const lastReported =
        s.recording_mode === 'ranges'
          ? s.participants
              .flatMap((p) => p.entries || [])
              .reduce((last, entry) => Math.max(last, entry.end_game), 0)
          : s.total_rounds;
      const totalRounds = lastReported || s.total_rounds;
      const trimming = action === 'settle' && totalRounds < s.total_rounds;
      const warning = rounds !== totalRounds * 4;
      const incompleteGames = sessionIncompleteGames(s, totalRounds)
        .map(([start_game, end_game]) => gameRangeLabel({ start_game, end_game }))
        .join('、');
      modal(/* HTML */ `
        <h2>${action === 'settle' ? '結算' : '重新開放'}「${esc(s.title || '日常牌局')}」？</h2>
        <p>
          ${action === 'settle'
            ? '結算後將納入帳本；修改成績前需重新開放牌局。'
            : '玩家將可再次修改成績，排行與帳本也會更新。'}
        </p>
        ${trimming
          ? `<p class="warning">${gameRangeLabel({ start_game: totalRounds + 1, end_game: s.total_rounds })}尚未填寫成績，將移除並以 ${totalRounds} 將結算。</p>`
          : ''}
        <form id="confirm-form">
          ${action === 'settle' && warning
            ? `<p class="warning">${incompleteGames ? `${incompleteGames}的成績尚未齊全。` : '成績尚未齊全，請核對後再結算。'}</p><label class="checkbox-label"><input name="ack" type="checkbox" required>我已核對，確認結算</label>`
            : ''}
          ${confirmationActions(
            action === 'settle' ? (trimming ? `以 ${totalRounds} 將結算` : '結算牌局') : '重新開放',
          )}
        </form>
      `);
      const acknowledgment = $('#confirm-form [name="ack"]');
      if (acknowledgment) {
        const submit = $('#confirm-form [type="submit"]');
        submit.disabled = !acknowledgment.checked;
        acknowledgment.onchange = () => {
          submit.disabled = !acknowledgment.checked;
        };
      }
      bindForm('#confirm-form', (f) =>
        api(`sessions/${id}/${action}`, {
          version: s.version,
          revision: s.revision,
          acknowledgeWarning: f.has('ack'),
          ...(trimming ? { trimToRounds: totalRounds } : {}),
        }),
      );
    }
  } catch (err) {
    const search = $('#session-player-search');
    if (
      action === 'create-session-player' &&
      search &&
      (err.status === 400 || err.message.startsWith('此姓名'))
    ) {
      showFieldWarning(search, err.message);
      search.focus({ preventScroll: true });
    } else toast(err.message);
  } finally {
    finishActionPending();
    b.disabled = false;
  }
});
document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!form.matches('[data-result-form],[data-settings-form]')) return;
  e.preventDefault();
  const button = e.submitter;
  if (button?.getAttribute('aria-busy') === 'true') return;
  const finishPending = pendingControl(button);
  // Saving one card must not discard unfinished entries in the other cards.
  const drafts = [...document.querySelectorAll('form[data-dirty="true"]')]
    .filter((other) => other !== form && (!other.closest('dialog') || other.closest('dialog').open))
    .map((other) => ({
      selector: other.dataset.resultForm
        ? `[data-result-form="${other.dataset.resultForm}"][data-player="${other.dataset.player}"]`
        : `[data-settings-form="${other.dataset.settingsForm}"]`,
      version: other.dataset.version,
      fields: [...other.querySelectorAll('input,textarea,select')].map((input) => ({
        name: input.name,
        value: input.value,
        checked: input.checked,
        type: input.type,
      })),
    }));
  try {
    const data = new FormData(form);
    const scoreTransition = captureScoreEditor(form);
    if (form.dataset.resultForm) {
      await api(`sessions/${form.dataset.resultForm}/result`, {
        playerId: form.dataset.player,
        version: Number(form.dataset.version),
        points: pointsFromForm(data),
        rounds: Number(data.get('rounds')),
        note: data.get('note'),
        ...(form.dataset.ranges
          ? {
              ...gameRangeFromForm(form),
              ...(form.dataset.entry ? { entryId: form.dataset.entry } : {}),
            }
          : {}),
      });
    } else {
      await api(`sessions/${form.dataset.settingsForm}/settings`, {
        version: Number(form.dataset.version),
        title: data.get('title'),
        date: data.get('date'),
        startTime: data.get('startTime') || null,
        ...(data.has('total')
          ? {
              totalRounds: Number(data.get('total')),
              base: data.get('base'),
              tai: data.get('tai'),
              multiplier: data.get('multiplier'),
            }
          : {}),
      });
    }
    if (scoreTransition) prepareScoreEditorCollapse(form);
    if (form.closest('dialog')) close();
    await refresh();
    finishScoreEditor(document, scoreTransition);
    for (const draft of drafts) {
      const restored = document.querySelector(draft.selector);
      if (!restored) continue;
      // Retain the original version so a concurrent edit is still rejected.
      restored.dataset.version = draft.version;
      restored.dataset.dirty = 'true';
      for (const field of draft.fields) {
        const input = [...restored.querySelectorAll('input,textarea,select')].find(
          (candidate) =>
            candidate.name === field.name &&
            (field.type !== 'radio' || candidate.value === field.value),
        );
        if (!input) continue;
        if (field.type === 'radio' || field.type === 'checkbox') input.checked = field.checked;
        else input.value = field.value;
        if (input.matches('[data-autogrow-note]')) growResultNote(input);
      }
      if (restored.dataset.resultForm) updateResultPreview({ target: restored.elements.magnitude });
    }
    toast('已儲存。');
    const savedForm = form.dataset.resultForm
      ? document.querySelector(
          `[data-result-form="${form.dataset.resultForm}"][data-player="${form.dataset.player}"]`,
        )
      : document.querySelector(`[data-settings-form="${form.dataset.settingsForm}"]`);
    confirmControl(savedForm);
  } catch (error) {
    if (form.dataset.resultForm && (!error.status || error.status === 400)) {
      const name = error.message.includes('參與圈數')
        ? 'roundsPlayed'
        : error.message.includes('參與將數')
          ? 'rounds'
          : error.message.includes('心得')
            ? 'note'
            : error.message.includes('點數')
              ? 'magnitude'
              : null;
      if (name) {
        const input = form.elements[name];
        if (name === 'roundsPlayed')
          setSubstitutionVisibility(input.closest('[data-game-selector]'), true);
        setFieldWarning(input, form.querySelector(`[data-field-warning="${name}"]`), error.message);
        input.focus();
      } else {
        const warning = form.querySelector('[data-result-warning]');
        warning.textContent = error.message;
        warning.hidden = false;
      }
    } else toast(error.message);
  } finally {
    finishPending();
  }
});
document.addEventListener('input', updateResultPreview);
document.addEventListener('click', handleGameSelection);
document.addEventListener('change', handleGameSelection);
document.addEventListener('change', updateResultPreview);
function updateResultPreview(e) {
  if (e.target.closest('[data-game-substitution]')) return;
  const editable = e.target.closest('[data-result-form],[data-settings-form]');
  if (editable) editable.dataset.dirty = 'true';
  const form = e.target.closest('[data-result-form]');
  if (!form) return;
  syncScoreSign(form);
  for (const input of form.querySelectorAll('[aria-invalid="true"]')) {
    const feedback = form.querySelector(`[data-field-warning="${input.name}"]`);
    if (feedback && fieldWarningValueChanged(input))
      setFieldWarning(input, feedback, fieldValidationMessage(input));
  }
  form.querySelector('[data-result-warning]').hidden = true;
}
let sessionTimeKey;
function refreshSessionTime() {
  if (!pageReady) return;
  const now = new Date();
  const key = state.sessions.map((s) => `${s.id}:${sessionPhase(s, now)}`).join('|');
  if (sessionTimeKey !== undefined && key !== sessionTimeKey) {
    const route = resolveRoute(location.pathname);
    if (route.page === 'sessions') render();
    else if (route.page === 'session') {
      const session = state.sessions.find((s) => s.id === route.id);
      const badge = $('.session-detail-card .session-status');
      if (session && badge) {
        if (badge.classList.contains('future') && sessionPhase(session, now) === 'active') {
          render();
          sessionTimeKey = key;
          return;
        }
        badge.outerHTML = sessionStatus(session, { admin: state.admin });
        const join = $('.session-detail-card [data-action="join"]');
        if (join)
          join.textContent = sessionPhase(session, now) === 'future' ? '預先加入' : '加入牌局';
      }
    }
  }
  sessionTimeKey = key;
}
setInterval(refreshSessionTime, 1000);
setInterval(refreshPaymentReminders, 30000);
function resumeSessionPage() {
  if (document.hidden) return;
  refreshSessionTime();
  revalidateSessionPage();
}
function revalidateSessionPage() {
  // Navigation and foregrounding can reuse an old in-memory session list.
  // Keep that list visible if the connection is unavailable.
  if (resumeRequest) return;
  const pending = refresh({ resume: true }).catch(() => {});
  resumeRequest = pending;
  pending.finally(() => {
    if (resumeRequest === pending) resumeRequest = null;
  });
}
document.addEventListener('visibilitychange', resumeSessionPage);
window.addEventListener('focus', resumeSessionPage);
setInterval(() => {
  if (
    !document.hidden &&
    ['sessions', 'session', 'rankings', 'profile', 'player'].includes(
      resolveRoute(location.pathname).page,
    )
  )
    revalidateSessionPage();
}, 5000);
window.addEventListener('pageshow', (event) => {
  if (event.persisted) restoreHistoryPage();
  else refreshSessionTime();
});

twoColumnSessions.addEventListener('change', () => {
  if (!state) return;
  const page = resolveRoute(location.pathname).page;
  if (
    !['sessions', 'profile', 'player'].includes(page) &&
    !(page === 'rankings' && location.hash === '#profile')
  )
    return;
  render();
});
window.addEventListener('popstate', restoreHistoryPage);
window.addEventListener('hashchange', () => {
  if (location.pathname === '/') {
    const destination = legacyDestination(location.hash);
    if (destination) navigate(destination, true);
  }
});
enablePlayerTitleSizing();
if (location.pathname === '/')
  await navigate(legacyDestination(location.hash) || '/sessions', true);
else await visitPage();
