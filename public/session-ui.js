import { moneyMicros, moneyMarkup } from './money.js';
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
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
        <label for="${prefix}-points">淨輸贏（點）</label>
        <input
          id="${prefix}-points"
          name="magnitude"
          type="number"
          inputmode="decimal"
          min="0"
          max="999999999.99"
          step="0.01"
          ${selected === 'zero' ? 'disabled' : 'required'}
          placeholder="輸入點數"
          value="${p.points === null ? '' : Math.abs(p.points) / 100}"
        />
      </div>
      <div>
        <label for="${prefix}-rounds">參與將數</label>
        <input
          id="${prefix}-rounds"
          name="rounds"
          type="number"
          inputmode="numeric"
          min="1"
          max="${s.total_rounds || 1000000}"
          step="1"
          required
          placeholder="實際參與"
          value="${p.rounds ?? ''}"
        />
      </div>
    </div>
    <p class="subtle conversion" aria-live="polite">
      金額 = 淨輸贏 × ${s.multiplier_units / 10000}（美元）
    </p>
    <label for="${prefix}-note">心得（選填）</label>
    <textarea
      id="${prefix}-note"
      name="note"
      rows="2"
      maxlength="500"
      placeholder="記下這場牌局的心得…"
    >
${esc(p.note || '')}</textarea
    >
  `;
}
export function pointsFromForm(form) {
  if (form.get('outcome') === 'zero') return '0';
  const value = form.get('magnitude');
  if (typeof value !== 'string' || !/^\d{1,9}(\.\d{1,2})?$/.test(value))
    throw new Error('請輸入不含正負號的點數，最多兩位小數。');
  if (!['win', 'loss'].includes(form.get('outcome'))) throw new Error('請選擇輸、贏或持平。');
  return (form.get('outcome') === 'loss' ? '-' : '') + value;
}
export function sessionStatus(s) {
  const settled = s.status === 'settled';
  const icon = settled
    ? '<path d="m3 8 3 3 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />'
    : '<circle cx="8" cy="8" r="3" fill="currentColor" />';
  return `<span class="badge session-status ${settled ? 'settled' : ''}"><svg viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>${settled ? '已結算' : '進行中'}</span>`;
}

export function sessionHeading(
  s,
  { detail = false, admin = false, canJoin = false, canLeave = false } = {},
) {
  const title = esc(s.title || '日常牌局');
  const pencil = (action, label) =>
    detail && admin
      ? `<button type="button" class="session-rename" data-action="${action}" data-id="${esc(s.id)}" aria-label="${label}" title="${label}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="m16 3 5 5M3 21l5-1L21 7a2 2 0 0 0-5-5L3 15v6Z"/></svg></button>`
      : '';
  const rename = pencil('rename', '更改牌局名稱');
  return `<div class="card-top"><p class="eyebrow session-date">${esc(s.date)}${pencil('date', '更改牌局日期')}</p>${sessionStatus(s)}</div>
    <div class="session-title-row">${detail ? `<h1><span class="session-name" title="${title}">${title}</span>${rename}</h1>` : `<h3><a href="/sessions/${esc(s.id)}">${title}</a></h3>`}
      ${canJoin ? `<button class="primary" data-action="join" data-id="${esc(s.id)}">加入牌局</button>` : ''}
      ${canLeave ? `<button data-action="leave" data-id="${esc(s.id)}">退出牌局</button>` : ''}
    </div>`;
}

export function renderSession(s, state, { amount, number }) {
  if (!s) return '<div class="empty">找不到牌局，可能已被刪除。</div>';
  const active = s.status === 'active',
    sum = s.participants.reduce((a, p) => a + (p.points ?? 0), 0),
    rounds = s.participants.reduce((a, p) => a + (p.rounds ?? 0), 0),
    missing = s.participants.filter((p) => p.points === null).length,
    joined = s.participants.some((p) => p.id === state.playerId),
    warning = s.total_rounds && rounds !== s.total_rounds * 4;
  const settings =
    state.admin && active
      ? /* HTML */ `
          <form class="session-settings" data-settings-form="${s.id}" data-version="${s.version}">
            <div class="settings-top">
              <div>
                <label for="session-total">總將數</label>
                <input
                  id="session-total"
                  name="total"
                  type="number"
                  inputmode="numeric"
                  min="1"
                  max="1000000"
                  step="1"
                  placeholder="待確認"
                  value="${s.total_rounds ?? ''}"
                />
              </div>
              <div class="balance">
                <strong>淨輸贏合計：${number(sum / 100)} 點</strong>
                <small>
                  ${missing ? `${missing} 位尚未填寫` : '成績已齊全'} · 參與 ${rounds} 將
                </small>
              </div>
            </div>
            ${scoringFields(s)}
            <label class="checkbox-label">
              <input type="checkbox" name="finalized" ${s.finalized ? 'checked' : ''} />
              確認最終總將數
            </label>
            <button type="submit">儲存牌局設定</button>
          </form>
        `
      : /* HTML */ `
          <div class="settings-top">
            <div class="balance">
              <strong>總將數：${s.total_rounds ?? '待確認'}</strong>
              <small>${s.finalized ? '已確認' : '待管理員確認'}</small>
            </div>
            <div class="balance">
              <strong>淨輸贏合計：${number(sum / 100)} 點</strong>
              <small>${missing ? `${missing} 位尚未填寫` : '成績已齊全'} · 參與 ${rounds} 將</small>
            </div>
          </div>
          <p class="session-rules">
            底／台：
            <strong>${s.base_units / 100}／${s.tai_units / 100}</strong>
            　金額倍率：
            <strong>${s.multiplier_units / 10000}×</strong>
          </p>
        `;
  return /* HTML */ `
    <a href="/sessions" class="back-button">← 返回主頁面</a>
    <section class="card session-detail-card">
      ${sessionHeading(s, {
        detail: true,
        admin: state.admin,
        canJoin: active && !joined,
        canLeave:
          active && joined && s.participants.find((p) => p.id === state.playerId).points === null,
      })}
      <div class="session-detail-settings">
        ${settings}
        <p class="subtle">實際金額 = 淨輸贏（點）× 倍率，單位為美元（USD）。</p>
      </div>
    </section>
    ${warning
      ? /* HTML */ `
          <div class="warning">
            參與將數合計 ${rounds}，與總將數 ×
            4（${s.total_rounds * 4}）不同。三人牌局或其他輪替情況可由管理員確認後結算。
          </div>
        `
      : ''}
    <div class="section-head">
      <h2>玩家與成績</h2>
      <span class="subtle">${s.participants.length} 位玩家</span>
    </div>
    <div class="participant-grid">
      ${s.participants
        .slice()
        .sort((a, b) => Number(b.id === state.playerId) - Number(a.id === state.playerId))
        .map((p) => {
          const canEdit = active && (state.admin || p.id === state.playerId);
          return /* HTML */ `
            <article class="card participant">
              <div class="card-top">
                <h3>
                  <a href="/players/${p.id}">${esc(p.name)}</a>
                  ${p.id === state.playerId ? ' <small>你</small>' : ''}
                </h3>
                ${p.points === null
                  ? '<span class="badge">尚未填寫</span>'
                  : '<span class="badge">已填寫</span>'}
              </div>
              ${canEdit
                ? /* HTML */ `
                    <form
                      data-result-form="${s.id}"
                      data-player="${p.id}"
                      data-version="${p.result_version || 0}"
                      data-multiplier="${s.multiplier_units}"
                    >
                      ${resultFields(s, p, p.id)}
                      <div class="entry-actions">
                        <button class="primary" type="submit">儲存成績</button>
                        ${p.points !== null
                          ? /* HTML */ `
                              <button
                                class="danger-text"
                                type="button"
                                data-action="delete-result"
                                data-id="${s.id}"
                                data-player="${p.id}"
                              >
                                刪除成績
                              </button>
                            `
                          : ''}
                      </div>
                    </form>
                  `
                : /* HTML */ `
                    <div class="result-summary">
                      <div>
                        <small>淨輸贏（點）</small>
                        <strong>${p.points === null ? '尚未填寫' : amount(p.points)}</strong>
                      </div>
                      <div>
                        <small>參與將數</small>
                        <strong>${p.rounds ?? '—'}</strong>
                      </div>
                    </div>
                  `}${!canEdit && p.points !== null && p.note
                ? `<div class="result-note"><small>心得</small><p>${esc(p.note)}</p></div>`
                : ''}${p.points !== null
                ? /* HTML */ `
                    <div class="cash-summary">
                      實際金額
                      <strong>${moneyMarkup(moneyMicros(p.points, s.multiplier_units))}</strong>
                    </div>
                  `
                : ''}
            </article>
          `;
        })
        .join('')}
    </div>
    ${!s.participants.length
      ? '<div class="empty">尚無玩家加入，歡迎第一位上桌。</div>'
      : ''}${state.admin
      ? /* HTML */ `
          <div class="card">
            <h2>管理員控制</h2>
            <div class="actions">
              ${active
                ? /* HTML */ `
                    <button class="primary" data-action="settle" data-id="${s.id}">結算牌局</button>
                  `
                : /* HTML */ `
                    <button data-action="reopen" data-id="${s.id}">重新開放牌局</button>
                  `}
              <button class="danger-text" data-action="delete" data-id="${s.id}">
                ${active ? '刪除進行中的牌局' : '刪除牌局紀錄'}
              </button>
            </div>
            <p class="subtle">
              ${active
                ? '結算需要確認總將數、每位玩家的完整成績，以及點數合計剛好為 0。'
                : '修改成績或倍率前，請先重新開放牌局。'}
            </p>
          </div>
        `
      : ''}
  `;
}
