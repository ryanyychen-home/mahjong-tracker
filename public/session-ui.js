import { escapeHtml as esc, pencilIcon, playerAvatars } from './ui.js';
import { sessionPhase } from './session-time.js';
import { sessionChatShell } from './session-chat.js';
import { gameRangeLabel, gameBalanceWarnings } from './game-progress.js';
import { gameSelector } from './game-selector.js';
import { sessionGamesOverview, sessionAdminControls } from './session-games.js';

export function sessionBalanceWarning(session) {
  const warnings = gameBalanceWarnings(session);
  if (!warnings.length) return '';
  const balance = (units) => {
    const absolute = units < 0n ? -units : units;
    const fraction = (absolute % 100n).toString().padStart(2, '0').replace(/0+$/, '');
    return `${units < 0n ? '−' : '+'}${(absolute / 100n).toLocaleString('zh-TW')}${fraction ? '.' + fraction : ''}`;
  };
  return `<div class="session-balance-warning" role="status"><span aria-hidden="true">⚠</span><div><strong>成績點數不平衡</strong>${warnings.map((warning) => `<p>${gameRangeLabel(warning)}已完成填寫，點數合計 ${balance(warning.points)} 點，請確認成績。</p>`).join('')}</div></div>`;
}
export function scoringFields(s = {}, prefix = 'settings') {
  return /* HTML */ `
    <div class="scoring-fields">
      <div>
        <label for="${prefix}-base">底</label>
        <input
          id="${prefix}-base"
          name="base"
          type="number"
          inputmode="decimal"
          min="0.01"
          max="1000000"
          step="0.01"
          required
          value="${(s.base_units ?? 300) / 100}"
        />
      </div>
      <div>
        <label for="${prefix}-tai">台</label>
        <input
          id="${prefix}-tai"
          name="tai"
          type="number"
          inputmode="decimal"
          min="0.01"
          max="1000000"
          step="0.01"
          required
          value="${(s.tai_units ?? 100) / 100}"
        />
      </div>
      <div>
        <label for="${prefix}-multiplier">金額倍率 ×</label>
        <input
          id="${prefix}-multiplier"
          name="multiplier"
          type="number"
          inputmode="decimal"
          min="0.0001"
          max="10000"
          step="0.0001"
          required
          value="${(s.multiplier_units ?? 2500) / 10000}"
        />
      </div>
    </div>
  `;
}
export function resultFields(s, p, prefix = 'entry') {
  const selected = p.points < 0 ? 'loss' : 'win';
  return /* HTML */ `
    <div class="result-entry-grid">
      <div class="result-score-fields">
        <div class="result-fields">
          <div class="result-points">
            <label for="${prefix}-points">淨輸贏</label>
            <div
              class="signed-score-input"
              data-score-sign-field
              data-outcome="${selected}"
              data-zero="${p.points === 0}"
            >
              <input type="hidden" name="outcome" value="${selected}" />
              <button
                type="button"
                class="score-sign-toggle"
                data-score-sign
                aria-label="${selected === 'loss' ? '改為正分' : '改為負分'}"
                aria-pressed="${selected === 'loss'}"
                title="切換正負分"
              >
                ${selected === 'loss' ? '−' : '＋'}
              </button>
              <input
                id="${prefix}-points"
                name="magnitude"
                type="text"
                inputmode="numeric"
                pattern="[0-9]*"
                maxlength="9"
                autocomplete="off"
                required
                placeholder="輸入點數"
                aria-describedby="${prefix}-points-warning"
                value="${p.points == null ? '' : Math.abs(p.points) / 100}"
              />
            </div>
            <p
              id="${prefix}-points-warning"
              class="field-warning"
              data-field-warning="magnitude"
              role="alert"
              hidden
            ></p>
          </div>
          ${s.recording_mode === 'ranges'
            ? gameSelector(s, p)
            : `<div>
            <label for="${prefix}-rounds">參與將數</label>
            <input
              id="${prefix}-rounds"
              name="rounds"
              type="number"
              inputmode="numeric"
              min="1"
              max="${s.total_rounds}"
              step="1"
              required
              placeholder="實際參與"
              aria-describedby="${prefix}-rounds-warning"
              value="${p.rounds ?? ''}"
            />
            <p
              id="${prefix}-rounds-warning"
              class="field-warning"
              data-field-warning="rounds"
              role="alert"
              hidden
            ></p>
          </div>`}
        </div>
      </div>
      <div class="result-notes">
        <label for="${prefix}-note">心得</label>
        <textarea
          id="${prefix}-note"
          name="note"
          rows="1"
          data-autogrow-note
          maxlength="500"
          placeholder="這一局，有什麼想說的？"
          aria-describedby="${prefix}-note-warning"
        >
${esc(p.note || '')}</textarea
        >
        <p
          id="${prefix}-note-warning"
          class="field-warning"
          data-field-warning="note"
          role="alert"
          hidden
        ></p>
      </div>
    </div>
  `;
}
export function pointsFromForm(form) {
  if (form.get('outcome') === 'zero') return '0';
  const value = form.get('magnitude');
  if (typeof value !== 'string' || !/^\d{1,9}$/.test(value))
    throw new Error('請輸入不含正負號的整數點數。');
  if (/^0+$/.test(value)) return '0';
  if (!['win', 'loss'].includes(form.get('outcome'))) throw new Error('請選擇輸、贏或持平。');
  return (form.get('outcome') === 'loss' ? '-' : '') + value;
}
export function sessionStatus(s, { admin = false } = {}) {
  const settled = s.status === 'settled';
  const future = sessionPhase(s) === 'future';
  const icon = settled
    ? '<path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />'
    : '<circle cx="8" cy="8" r="3" fill="currentColor" />';
  const interactive = admin && !future;
  const label = settled ? '已結算' : future ? '未來牌局' : '進行中';
  const action = settled ? 'reopen' : 'settle';
  const actionLabel = settled ? '重新開放牌局' : '結算牌局';
  const tag = interactive ? 'button' : 'span';
  return `<${tag} class="badge session-status ${settled ? 'settled' : ''} ${future ? 'future' : ''}${interactive ? ' session-status-action' : ''}"${interactive ? ` type="button" data-action="${action}" data-id="${esc(s.id)}" aria-label="${label}，${actionLabel}" title="${actionLabel}" aria-haspopup="dialog"` : ''}><svg viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>${label}</${tag}>`;
}

export function sessionHeading(
  s,
  {
    detail = false,
    admin = false,
    canJoin = false,
    canLeave = false,
    back = { href: '/sessions', label: '返回牌局大廳' },
  } = {},
) {
  const title = esc(s.title || '日常牌局');
  return `<div class="card-top ${detail ? 'session-detail-top' : ''}">${detail ? `<a href="${esc(back.href)}" class="back-button session-back" aria-label="${esc(back.label)}" title="${esc(back.label)}"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m11 5-5 5 5 5M6 10h10" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : ''}<p class="eyebrow session-date">${esc(s.date)}${s.start_time ? `<span class="session-time">${esc(s.start_time)}</span>` : ''}</p>${sessionStatus(s, { admin })}</div>
    <div class="session-title-row">${detail ? `<h1><span class="session-name" title="${title}">${title}</span></h1>` : `<h3><a href="/sessions/${esc(s.id)}">${title}</a></h3>`}
      ${canJoin ? `<button class="primary" data-action="join" data-id="${esc(s.id)}">${sessionPhase(s) === 'future' ? '預先加入' : '加入牌局'}</button>` : ''}
      ${canLeave ? `<button data-action="leave" data-id="${esc(s.id)}">退出牌局</button>` : ''}
    </div>`;
}

export function resultForm(s, p) {
  return /* HTML */ `
    <form
      data-result-form="${esc(s.id)}"
      data-player="${esc(p.id)}"
      data-version="${p.result_version || 0}"
      ${s.recording_mode === 'ranges'
        ? `data-ranges="true" data-entry="${esc(p.entry_id || '')}"`
        : ''}
    >
      ${resultFields(s, p, p.id)}
      <p class="field-warning" data-result-warning role="alert" hidden></p>
      <div class="entry-actions">
        <button class="primary" type="submit">儲存成績</button>
        ${p.points !== null && s.recording_mode !== 'ranges'
          ? `<button class="danger-text" type="button" data-action="delete-result" data-id="${esc(s.id)}" data-player="${esc(p.id)}">刪除成績</button>`
          : ''}
      </div>
    </form>
  `;
}

export function sessionGameCountField(id, total = 1) {
  return /* HTML */ `
    <label for="${id}">總將數</label>
    <input
      id="${id}"
      name="total"
      type="number"
      inputmode="numeric"
      min="1"
      max="1000000"
      step="1"
      required
      value="${total}"
    />
  `;
}

export function sessionSettingsForm(s) {
  return `<form class="session-settings" data-settings-form="${esc(s.id)}" data-version="${s.version}">
    <label for="session-title">牌局名稱（選填）</label>
    <input id="session-title" name="title" maxlength="100" value="${esc(s.title || '')}" />
    <div class="session-schedule-fields">
      <div><label for="session-date">牌局日期 *</label><input id="session-date" type="date" name="date" value="${esc(s.date)}" required /></div>
      <div><label for="session-time">開始時間（選填）</label><input id="session-time" type="time" name="startTime" step="60" value="${esc(s.start_time || '')}" /></div>
    </div>
    <p class="subtle">洛杉磯時間；未設定時間時，預設於牌局當天 08:00 開始。</p>
    ${s.status === 'active' ? `${sessionGameCountField('session-total', s.total_rounds)} ${scoringFields(s)}` : ''}
    <button class="primary" type="submit">儲存牌局設定</button>
  </form>`;
}

export function sessionSettingsPanel(s, state) {
  if (!state.admin) return '';
  return `<h2>牌局設定</h2>${sessionSettingsForm(s)}${sessionAdminControls(s, state)}`;
}

export function sessionHistory(sessions, state, { amount }) {
  const months = new Map();
  for (const s of sessions) {
    const month = s.date.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month).push(s);
  }
  return [...months]
    .map(([month, entries]) => {
      const [year, number] = month.split('-');
      return /* HTML */ `
        <section class="history-month" aria-label="${year} 年 ${Number(number)} 月">
          <h3 class="history-month-title">${year} 年 ${Number(number)} 月</h3>
          <div class="sessions-grid">
            ${entries
              .map((s) => {
                const me = s.participants.find((p) => p.id === state.playerId);
                return /* HTML */ `
                  <article class="card history-card">
                    <div class="history-card-content">
                      <div class="history-card-heading">
                        <h4>
                          <a class="history-card-link" href="/sessions/${esc(s.id)}">
                            ${esc(s.title || '日常牌局')}
                          </a>
                        </h4>
                        ${sessionStatus(s, { admin: state.admin })}
                      </div>
                      <p class="history-card-meta">
                        <time datetime="${esc(s.date)}">${esc(s.date)}</time>
                        · ${s.total_rounds} 將
                      </p>
                      ${playerAvatars(s.participants, state.playerId)} ${sessionBalanceWarning(s)}
                      ${me
                        ? `<p class="history-card-result">你的成績：${me.points === null ? '尚未填寫' : `${amount(me.points)} 點`}</p>
                         ${me.note ? `<p class="history-card-note">${esc(me.note)}</p>` : ''}`
                        : state.playerId
                          ? '<p class="history-card-meta">你未參與</p>'
                          : ''}
                    </div>
                  </article>
                `;
              })
              .join('')}
          </div>
        </section>
      `;
    })
    .join('');
}

export function inlineScoreForm(session, draft, { entry, dismissible = true } = {}) {
  const heading = entry ? gameRangeLabel(entry) : '新增成績';
  return `<div class="inline-score-heading">
    <h3>${heading}</h3>
    ${dismissible ? (entry ? '<button type="button" data-cancel-score>取消</button>' : '<button type="button" class="score-discard" data-cancel-score aria-label="放棄編輯" title="放棄編輯"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>') : ''}
  </div>${resultForm(session, draft)}`;
}

export function mySessionResults(s, state, { amount }) {
  if (!state.playerId)
    return '<div class="empty">選擇玩家後，即可查看和填寫自己的成績。<button type="button" data-action="payment-profile">選擇玩家</button></div>';
  const participant = s.participants.find((p) => p.id === state.playerId);
  if (!participant)
    return `<div class="empty">你尚未加入此牌局。${s.status === 'active' ? `<button type="button" class="primary" data-action="join" data-id="${esc(s.id)}">${sessionPhase(s) === 'future' ? '預先加入' : '加入牌局'}</button>` : ''}</div>`;
  if (sessionPhase(s) === 'future')
    return '<div class="empty">你已報名此牌局，開始後即可在這裡填寫成績。</div>';
  const editable = s.status === 'active';
  const summary = `<dl class="my-session-totals"><div><dt>淨輸贏</dt><dd>${participant.points === null ? '—' : amount(participant.points)}</dd></div><div><dt>參與將數</dt><dd>${participant.rounds === null ? '—' : `${participant.rounds} 將`}</dd></div></dl>`;
  const hasEntries = Boolean(participant.entries?.length);
  const editor = (content = '') =>
    `<div id="my-score-editor" class="inline-score-editor" ${content ? '' : 'hidden'}>${content}</div>`;
  return `<section class="my-session-results" aria-label="我的成績紀錄">
    ${summary}
    ${!editable ? '<p class="subtle">牌局已結算。需要更正時，請由管理員重新開放牌局。</p>' : ''}
    ${
      s.recording_mode === 'ranges'
        ? editable && !hasEntries
          ? editor(inlineScoreForm(s, nextGameEntry(s, participant), { dismissible: false }))
          : `${gameResultLedger(s, participant, { amount, editable, editor: editable ? editor() : '' })}${!hasEntries ? '<p class="subtle">尚未填寫成績。</p>' : ''}`
        : editable
          ? resultForm(s, participant)
          : participant.note
            ? `<p class="my-result-note">${esc(participant.note)}</p>`
            : ''
    }
  </section>`;
}

export function renderSession(
  s,
  state,
  { amount, view, back, scoresExpanded = false, scoresPage = 0 },
) {
  if (!s) return '<div class="empty">找不到牌局，可能已被刪除。</div>';
  const active = s.status === 'active',
    future = sessionPhase(s) === 'future',
    joined = s.participants.some((p) => p.id === state.playerId);
  const selected = ['mine', 'overview', 'games'].includes(view)
    ? view
    : joined && active && !future
      ? 'mine'
      : 'games';
  const settings = /* HTML */ `
    <div class="session-settings-heading">
      <h2>牌局設定</h2>
      ${state.admin
        ? `<button type="button" class="session-rename" data-action="settings" data-id="${esc(s.id)}" aria-label="編輯牌局設定" title="編輯牌局設定">${pencilIcon}</button>`
        : ''}
    </div>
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
        ${state.admin && active
          ? `<button type="button" class="session-add-game" data-action="add-game" data-id="${esc(s.id)}" aria-label="總將數增加一將" ${s.total_rounds >= 1000000 ? 'disabled' : ''}>+ 1</button>`
          : ''}
      </span>
    </div>
  `;
  return /* HTML */ `
    <section class="card session-detail-card">
      ${sessionHeading(s, {
        detail: true,
        back,
        admin: state.admin,
        canJoin: active && !joined,
        canLeave:
          active && joined && s.participants.find((p) => p.id === state.playerId).points === null,
      })}
      <div class="session-detail-settings">${settings} ${sessionBalanceWarning(s)}</div>
    </section>
    <div class="ranking-tabs session-views" data-page-subtabs role="tablist" aria-label="牌局頁面">
      ${[
        ['mine', '我的成績'],
        ['overview', '聊天室'],
        ['games', '牌局總覽'],
      ]
        .map(
          ([key, label]) =>
            `<button type="button" role="tab" id="session-tab-${key}" data-session-view="${key}" aria-selected="${key === selected}" aria-controls="session-panel-${key}" tabindex="${key === selected ? 0 : -1}">${label}</button>`,
        )
        .join('')}
    </div>
    <div
      id="session-panel-mine"
      role="tabpanel"
      aria-labelledby="session-tab-mine"
      data-session-panel="mine"
      ${selected === 'mine' ? '' : 'hidden'}
    >
      ${mySessionResults(s, state, { amount })}
    </div>
    <div
      id="session-panel-overview"
      role="tabpanel"
      aria-labelledby="session-tab-overview"
      data-session-panel="overview"
      ${selected === 'overview' ? '' : 'hidden'}
    >
      ${future
        ? '<p class="empty">牌局開始後，玩家填寫的心得會顯示在這裡。</p>'
        : sessionChatShell(s, state)}
    </div>
    <div
      id="session-panel-games"
      role="tabpanel"
      aria-labelledby="session-tab-games"
      data-session-panel="games"
      ${selected === 'games' ? '' : 'hidden'}
    >
      ${sessionGamesOverview(s, state, { amount, expanded: scoresExpanded, page: scoresPage })}
    </div>
  `;
}

export function nextGameEntry(s, p) {
  return {
    ...p,
    points: null,
    rounds: null,
    note: '',
    start_game: '',
    end_game: '',
    rounds_played: 4,
  };
}

export function gameResultLedger(s, p, { amount, editable = true, editor = '' }) {
  return /* HTML */ `
    ${editable
      ? `<button type="button" class="primary range-add" data-action="range-edit" data-id="${esc(s.id)}" data-player="${esc(p.id)}">＋ 新增成績</button>`
      : ''}
    ${editor}
    <div class="range-ledger">
      ${[...(p.entries || [])]
        .sort((a, b) => b.start_game - a.start_game || b.end_game - a.end_game)
        .map(
          (entry) => `<div class="range-ledger-entry" data-result-row="${esc(entry.id)}">
        <div class="range-result-heading"><strong>${gameRangeLabel(entry)}</strong><span>${amount(entry.points)} 點</span></div>
        ${
          editable
            ? `<div class="participant-result-actions">
          <button type="button" class="session-rename danger-text" data-action="delete-range-result" data-id="${esc(s.id)}" data-player="${esc(p.id)}" data-entry="${esc(entry.id)}" aria-label="刪除${gameRangeLabel(entry)}成績">×</button>
          <button type="button" class="session-rename" data-action="range-edit" data-id="${esc(s.id)}" data-player="${esc(p.id)}" data-entry="${esc(entry.id)}" aria-label="編輯${gameRangeLabel(entry)}成績">${pencilIcon}</button>
        </div>`
            : ''
        }
        ${entry.note ? `<p>${esc(entry.note)}</p>` : ''}
      </div>`,
        )
        .join('')}
    </div>
  `;
}

// Toggle existing panels instead of rendering again, preserving unfinished scores.
export function selectSessionView(root, view, focus = false) {
  if (!['mine', 'overview', 'games'].includes(view)) return false;
  const tabs = [...root.querySelectorAll('[data-session-view]')];
  if (!tabs.length) return false;
  for (const tab of tabs) {
    const selected = tab.dataset.sessionView === view;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    if (selected && focus) tab.focus();
  }
  for (const panel of root.querySelectorAll('[data-session-panel]'))
    panel.hidden = panel.dataset.sessionPanel !== view;
  return true;
}
