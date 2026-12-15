import {
  escapeHtml as esc,
  pencilIcon,
  currentStreakMarkup,
  playerLink,
  playerAvatars,
} from './ui.js';
import { moneyMicros, moneyMarkup } from './money.js';
import { sessionPhase } from './session-time.js';
import { playerTotals, playerCurrentStreak } from './stats.js';
import { sessionChatShell } from './session-chat.js';
import { gameRangeLabel, gameResultLedger, nextGameEntry } from './game-ranges.js';
import { gameSelector } from './game-selector.js';
import { gameBalanceWarnings } from './game-progress.js';
import { playerGameStrip, sessionGamesOverview } from './session-games.js';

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
  const selected = p.points === 0 ? 'zero' : p.points < 0 ? 'loss' : 'win';
  return /* HTML */ `
    <div class="result-entry-grid">
      <div class="result-score-fields">
        <fieldset class="outcome">
          <legend>輸贏</legend>
          ${[
            ['win', '贏'],
            ['loss', '輸'],
            ['zero', '持平'],
          ]
            .map(
              ([value, label]) => /* HTML */ `
                <label>
                  <input
                    type="radio"
                    name="outcome"
                    value="${value}"
                    ${selected === value ? 'checked' : ''}
                  />
                  <span>${label}</span>
                </label>
              `,
            )
            .join('')}
        </fieldset>
        <div class="result-fields">
          <div>
            <label for="${prefix}-points">淨輸贏</label>
            <input
              id="${prefix}-points"
              name="magnitude"
              type="number"
              inputmode="numeric"
              min="0"
              max="999999999"
              step="1"
              ${selected === 'zero' ? 'disabled' : 'required'}
              placeholder="輸入點數"
              aria-describedby="${prefix}-points-warning"
              value="${p.points === null ? '' : Math.abs(p.points) / 100}"
            />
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
        <p class="subtle conversion" aria-live="polite">
          金額 = 淨輸贏 × ${s.multiplier_units / 10000}（美元）
        </p>
      </div>
      <div class="result-notes">
        <label for="${prefix}-note">心得（選填）</label>
        <textarea
          id="${prefix}-note"
          name="note"
          rows="3"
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
  if (!['win', 'loss'].includes(form.get('outcome'))) throw new Error('請選擇輸、贏或持平。');
  return (form.get('outcome') === 'loss' ? '-' : '') + value;
}
export function sessionStatus(s) {
  const settled = s.status === 'settled';
  const future = sessionPhase(s) === 'future';
  const icon = settled
    ? '<path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />'
    : '<circle cx="8" cy="8" r="3" fill="currentColor" />';
  return `<span class="badge session-status ${settled ? 'settled' : ''} ${future ? 'future' : ''}"><svg viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>${settled ? '已結算' : future ? '未來牌局' : '進行中'}</span>`;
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
  const pencil = (action, label) =>
    detail && admin
      ? `<button type="button" class="session-rename" data-action="${action}" data-id="${esc(s.id)}" aria-label="${label}" title="${label}">${pencilIcon}</button>`
      : '';
  const rename = pencil('rename', '更改牌局名稱');
  return `<div class="card-top ${detail ? 'session-detail-top' : ''}">${detail ? `<a href="${esc(back.href)}" class="back-button session-back" aria-label="${esc(back.label)}" title="${esc(back.label)}"><svg viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m11 5-5 5 5 5M6 10h10" stroke-linecap="round" stroke-linejoin="round"/></svg></a>` : ''}<p class="eyebrow session-date">${esc(s.date)}${s.start_time ? `<span class="session-time">${esc(s.start_time)}</span>` : ''}${pencil('date', '更改牌局日期與時間')}</p>${sessionStatus(s)}</div>
    <div class="session-title-row">${detail ? `<h1><span class="session-name" title="${title}">${title}</span>${rename}</h1>` : `<h3><a href="/sessions/${esc(s.id)}">${title}</a></h3>`}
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
      data-multiplier="${s.multiplier_units}"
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
  return /* HTML */ `
    <form class="session-settings" data-settings-form="${esc(s.id)}" data-version="${s.version}">
      ${sessionGameCountField('session-total', s.total_rounds)} ${scoringFields(s)}
      <button class="primary" type="submit">儲存牌局設定</button>
    </form>
  `;
}

export function addPlayerForm(s, players) {
  const available = players.filter((p) => !s.participants.some((member) => member.id === p.id));
  if (!available.length) return '<p class="subtle">所有玩家都已加入此牌局。</p>';
  return /* HTML */ `
    <form id="add-player-form">
      <label for="add-player">選擇玩家</label>
      <select id="add-player" name="playerId" required>
        <option value="">請選擇玩家</option>
        ${available.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}
      </select>
      <p class="subtle">加入後不會自動填寫成績；結算前仍需填寫實際淨輸贏與參與將數。</p>
      <button class="primary" type="submit">確認加入玩家</button>
    </form>
  `;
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
                  <a class="card history-card" href="/sessions/${esc(s.id)}">
                    <div class="history-card-content">
                      <div class="history-card-heading">
                        <h4>${esc(s.title || '日常牌局')}</h4>
                        ${sessionStatus(s)}
                      </div>
                      <p class="history-card-meta">
                        <time datetime="${esc(s.date)}">${esc(s.date)}</time>
                        · ${s.participants.length} 位玩家 · ${s.total_rounds} 將
                      </p>
                      ${playerAvatars(s.participants, state.playerId)} ${sessionBalanceWarning(s)}
                      ${me
                        ? `<p class="history-card-result">你的成績：${me.points === null ? '尚未填寫' : `${amount(me.points)} 點`}</p>
                         ${me.note ? `<p class="history-card-note">${esc(me.note)}</p>` : ''}`
                        : state.playerId
                          ? '<p class="history-card-meta">你未參與</p>'
                          : ''}
                    </div>
                    <svg
                      class="history-card-chevron"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.8"
                      aria-hidden="true"
                    >
                      <path d="m9 5 7 7-7 7" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                  </a>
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
  const heading = entry ? `編輯${gameRangeLabel(entry)}` : '新增成績';
  return `<div class="inline-score-heading">
    <h3>${heading}</h3>
    ${dismissible ? '<button type="button" data-cancel-score>取消</button>' : ''}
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
  const summary = `<dl class="my-session-totals"><div><dt>淨輸贏</dt><dd>${participant.points === null ? '尚未填寫' : amount(participant.points)}</dd></div><div><dt>參與將數</dt><dd>${participant.rounds === null ? '—' : `${participant.rounds} 將`}</dd></div></dl>`;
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

export function renderSession(s, state, { amount, view, back }) {
  if (!s) return '<div class="empty">找不到牌局，可能已被刪除。</div>';
  const active = s.status === 'active',
    future = sessionPhase(s) === 'future',
    joined = s.participants.some((p) => p.id === state.playerId);
  const selected = ['mine', 'overview', 'games'].includes(view)
    ? view
    : joined && active && !future
      ? 'mine'
      : 'overview';
  const settings = /* HTML */ `
    <div class="session-settings-heading">
      <h2>牌局設定</h2>
      ${state.admin && active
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
          ? `<button type="button" class="session-add-game" data-action="add-game" data-id="${esc(s.id)}" aria-label="總將數增加一將" ${s.total_rounds >= 1000000 ? 'disabled' : ''}>＋1 將</button>`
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
    <div class="ranking-tabs session-views" role="tablist" aria-label="牌局頁面">
      ${[
        ['mine', '我的成績'],
        ['overview', '牌局總覽'],
        ['games', '逐將總覽'],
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
      <div class="section-head session-players-heading">
        <h2>${future ? '報名玩家' : '玩家與成績'}</h2>
        <span class="subtle">${s.participants.length} 位玩家</span>
        ${state.admin && active
          ? `<button type="button" data-action="add-player" data-id="${esc(s.id)}">加入其他玩家</button>`
          : ''}
      </div>
      ${future
        ? `<p class="subtle">可預先加入；牌局當天 ${esc(s.start_time || '08:00')}（洛杉磯時間）起開放填寫成績。</p>`
        : ''}
      <div class="${future ? 'participant-grid future-player-grid' : 'participant-results'}">
        ${s.participants
          .slice()
          .sort((a, b) => Number(b.id === state.playerId) - Number(a.id === state.playerId))
          .map((p) => {
            const own = p.id === state.playerId;
            const removePlayer =
              state.admin && active
                ? `<button type="button" class="session-rename danger-text" data-action="remove-player" data-id="${esc(s.id)}" data-player="${esc(p.id)}" aria-label="移除${esc(p.name)}" title="移除玩家"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="7" r="4"/><path stroke-linecap="round" stroke-linejoin="round" d="M2 21v-2a7 7 0 0 1 14 0v2M17 10h5"/></svg></button>`
                : '';
            if (future) {
              const totals = playerTotals(state, p);
              return /* HTML */ `
                <article class="participant participant-future ${own ? 'participant-current' : ''}">
                  <div class="card-top">
                    <h3>${playerLink(p, { avatar: true })} ${own ? ' <small>你</small>' : ''}</h3>
                    ${removePlayer}
                  </div>
                  <div class="result-summary">
                    <div>
                      <small>累積輸贏</small>
                      <strong>${amount(totals.points)}</strong>
                    </div>
                    <div>
                      <small>累計參與將數</small>
                      <strong>${totals.rounds} 將</strong>
                    </div>
                    <div>
                      <small class="streak-label">連勝紀錄（場/將）</small>
                      <strong>
                        ${currentStreakMarkup(playerCurrentStreak(state, p.id))} /
                        ${currentStreakMarkup(playerCurrentStreak(state, p.id, 'game'))}
                      </strong>
                    </div>
                  </div>
                </article>
              `;
            }
            const editable = active && state.admin;
            return /* HTML */ `
              <article class="participant-result-row ${own ? 'participant-current' : ''}">
                <div class="participant-result-heading">
                  <h3>${playerLink(p, { avatar: true })} ${own ? ' <small>你</small>' : ''}</h3>
                  ${editable
                    ? `<div class="participant-result-actions">
                  ${removePlayer}
                  ${p.points !== null ? `<button type="button" class="session-rename danger-text" data-action="delete-result" data-id="${esc(s.id)}" data-player="${esc(p.id)}" aria-label="刪除${esc(p.name)}的成績" title="刪除成績"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/></svg></button>` : ''}
                  <button type="button" class="session-rename" data-action="edit-result" data-id="${esc(s.id)}" data-player="${esc(p.id)}" aria-label="${p.points === null ? '填寫' : '編輯'}${esc(p.name)}的成績" title="${p.points === null ? '填寫' : '編輯'}成績">${pencilIcon}</button>
                </div>`
                    : ''}
                </div>
                <dl class="participant-result-values">
                  <div>
                    <dt>淨輸贏</dt>
                    <dd>
                      ${p.points === null
                        ? '<span class="subtle">尚未填寫</span>'
                        : amount(p.points)}
                    </dd>
                  </div>
                  <div>
                    <dt>參與將數</dt>
                    <dd>${p.rounds === null ? '—' : `${p.rounds} 將`}</dd>
                  </div>
                  <div>
                    <dt>金額（USD）</dt>
                    <dd>
                      ${p.points === null
                        ? '—'
                        : moneyMarkup(moneyMicros(p.points, s.multiplier_units))}
                    </dd>
                  </div>
                </dl>
                ${s.recording_mode === 'ranges'
                  ? `<div class="player-game-ranges" data-game-strip-player="${esc(p.id)}">${playerGameStrip(s, p, { amount })}</div>`
                  : ''}
              </article>
            `;
          })
          .join('')}
      </div>
      ${!s.participants.length ? '<div class="empty">尚無玩家加入，歡迎第一位上桌。</div>' : ''}
      ${!future ? sessionChatShell(s, state) : ''}
      ${state.admin
        ? /* HTML */ `
            <div class="session-admin-controls">
              <h2>管理員控制</h2>
              <div class="actions">
                ${active && !future
                  ? /* HTML */ `
                      <button class="primary" data-action="settle" data-id="${s.id}">
                        結算牌局
                      </button>
                    `
                  : !active
                    ? /* HTML */ `
                        <button data-action="reopen" data-id="${s.id}">重新開放牌局</button>
                      `
                    : ''}
                <button class="danger-text" data-action="delete" data-id="${s.id}">
                  ${future ? '刪除未來牌局' : active ? '刪除進行中的牌局' : '刪除牌局紀錄'}
                </button>
              </div>
              ${future || active
                ? ''
                : `<p class="subtle">
              修改成績或倍率前，請先重新開放牌局。
            </p>`}
            </div>
          `
        : ''}
    </div>
    <div
      id="session-panel-games"
      role="tabpanel"
      aria-labelledby="session-tab-games"
      data-session-panel="games"
      ${selected === 'games' ? '' : 'hidden'}
    >
      ${sessionGamesOverview(s, state, { amount })}
    </div>
  `;
}
