import { escapeHtml as esc, playerAvatarContent } from './ui.js';
import { formatMoney, MIN_PAYMENT_MICROS } from './money.js';
import { comparePlayerNames } from './player-name.js';
import { zelleMarkup } from './zelle.js';

const paymentPlayerLink = (player, avatar = false) =>
  `<span class="payment-player">${avatar ? `<span class="avatar" aria-hidden="true">${playerAvatarContent({ ...player, name: player.name || '未知玩家' })}</span>` : ''}<span class="payment-player-name">${esc(player.name || '未知玩家')}</span></span>`;

export function paymentReminderLabel(until, now = Date.now()) {
  const minutes = Math.ceil((Number(until) - now) / 60000);
  if (!(minutes > 0)) return '催款';
  return `已提醒 · 剩 ${minutes >= 60 ? `${Math.ceil(minutes / 60)} 小時` : `${minutes} 分鐘`}`;
}

const paymentReminderIcon = (cooling) =>
  cooling
    ? '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2" stroke-linecap="round" stroke-linejoin="round"/>'
    : '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" stroke-linecap="round" stroke-linejoin="round"/>';

export function refreshPaymentReminders() {
  document.querySelectorAll('[data-reminder-until]').forEach((button) => {
    const label = paymentReminderLabel(button.dataset.reminderUntil);
    button.querySelector('span').textContent = label;
    button.title = label;
    const cooling = Number(button.dataset.reminderUntil) > Date.now();
    if (button.disabled !== cooling)
      button.querySelector('svg').innerHTML = paymentReminderIcon(cooling);
    button.disabled = cooling;
    button.setAttribute('aria-label', `${button.dataset.reminderRecipient}：${label}`);
  });
}

export const paymentMoney = (value) => formatMoney(BigInt(value), false).replace(/^[+−]/, '');
const balanceMarkup = (value) => {
  const color = value < 0n ? 'negative' : value > 0n ? 'positive' : 'neutral';
  const label = value < 0n ? '待付' : value > 0n ? '待收' : '已結清';
  const amount = formatMoney(value, false).replace(/^\+/, '');
  return `<span class="${color}" aria-label="${label} ${amount}">${amount}</span>`;
};
export function renderPayments(
  data,
  state,
  { loading = false, error = '', view = 'balances' } = {},
) {
  view = view === 'plan' ? 'plan' : 'balances';
  const heading =
    '<h1 class="sr-only">帳本</h1>' +
    `<div class="ranking-tabs payment-tabs" data-page-subtabs role="tablist" aria-label="款項檢視">${[
      ['balances', '帳本'],
      ['plan', '結算'],
    ]
      .map(
        ([key, label]) =>
          `<button type="button" role="tab" id="payment-tab-${key}" data-payment-view="${key}" aria-selected="${key === view}" aria-controls="payment-panel" tabindex="${key === view ? '0' : '-1'}">${label}</button>`,
      )
      .join('')}</div>`;
  const panel = `<div id="payment-panel" role="tabpanel" aria-labelledby="payment-tab-${view}" tabindex="0">`;
  if (!data)
    return (
      heading +
      panel +
      `<div class="empty" role="status">${error ? esc(error) : loading ? '正在計算轉帳安排…' : '正在載入付款資料…'}</div></div>`
    );
  const players = new Map(data.players.map((p) => [p.id, p]));
  const me = state.playerId;
  const directionClass = (payer, payee) =>
    !me ? '' : payer === me ? 'negative' : payee === me ? 'positive' : '';
  const mine = (p) => p.payerId === me || p.payeeId === me;
  const balance = data.balances.find((p) => p.id === me);
  const remaining = BigInt(balance?.remainingMicros || 0);
  const overview = `<section class="payment-overview" aria-label="付款摘要">
    <div><span>我的待結金額</span><strong>${me ? balanceMarkup(remaining) : '—'}</strong>${!me ? '<small>選擇玩家後查看個人款項</small>' : remaining === 0n ? '<small>目前無待付或待收款項</small>' : ''}</div>
  </section>`;
  if (view === 'balances') {
    const balances = new Map(data.balances.map((p) => [p.id, BigInt(p.remainingMicros)]));
    const ordered = data.players.slice().sort((a, b) => {
      const left = balances.get(a.id) ?? 0n;
      const right = balances.get(b.id) ?? 0n;
      return left > right ? -1 : left < right ? 1 : comparePlayerNames(a, b);
    });
    const table = (group, title, empty, showHeading = true) => {
      const rows = group
        .map((p) => {
          const value = balances.get(p.id) ?? 0n;
          return `<tr class="${p.id === me ? 'current-player-row' : ''}"><th scope="row">${paymentPlayerLink(p)}${p.id === me ? ' <small>你</small>' : ''}</th><td>${balanceMarkup(value)}</td></tr>`;
        })
        .join('');
      return `<section class="payment-balances">${showHeading ? `<h2>${title}</h2>` : ''}${rows ? `<div class="table-wrap"><table><caption class="sr-only">${title}，單位為美元</caption><thead><tr><th scope="col">玩家</th><th scope="col">待結金額（USD）</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty">${empty}</div>`}</section>`;
    };
    return (
      heading +
      overview +
      panel +
      (ordered.length
        ? table(
            ordered.filter((p) => (balances.get(p.id) ?? 0n) !== 0n),
            '未結款項',
            '目前沒有待結款項。',
            false,
          ) +
          table(
            ordered.filter((p) => (balances.get(p.id) ?? 0n) === 0n),
            '已結清',
            '目前沒有餘額為零的玩家。',
          )
        : '<div class="empty">尚無玩家，建立玩家後即可查看款項。</div>') +
      '</div>'
    );
  }

  const myTransfers = me ? data.transfers.filter(mine) : [];
  const others = me ? data.transfers.filter((p) => !mine(p)) : data.transfers;
  const row = (p) => {
    const payer = players.get(p.payerId),
      payee = players.get(p.payeeId);
    const belowMinimum = BigInt(p.amountMicros) < MIN_PAYMENT_MICROS;
    const canMark = !belowMinimum && (state.admin || mine(p));
    const contactId = `payment-contact-${p.payerId}-${p.payeeId}`;
    return `<article role="listitem" class="payment-row ${mine(p) ? 'payment-mine' : ''}">
      <div class="payment-row-main"><button type="button" class="payment-transfer-toggle" data-payment-contact-toggle aria-expanded="false" aria-controls="${esc(contactId)}"><span class="payment-parties">${paymentPlayerLink(payer || { id: p.payerId }, true)}<span aria-label="付款給">→</span>${paymentPlayerLink(payee || { id: p.payeeId }, true)}</span><strong class="payment-amount ${directionClass(p.payerId, p.payeeId)}">${paymentMoney(p.amountMicros)}</strong></button><div class="payment-row-main-actions">${p.payeeId === me && !belowMinimum ? `<button type="button" class="payment-reminder" data-reminder-until="${Number(p.reminderAfter) || 0}" data-reminder-recipient="${esc(payer?.name || '付款人')}" data-action="remind-payment" data-payer="${esc(p.payerId)}" aria-label="${p.reminderAfter > Date.now() ? `${esc(payer?.name || '付款人')}：${paymentReminderLabel(p.reminderAfter)}` : `提醒 ${esc(payer?.name || '付款人')} 結清款項`}" title="${p.reminderAfter > Date.now() ? paymentReminderLabel(p.reminderAfter) : '催款'}" ${p.reminderAfter > Date.now() ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${paymentReminderIcon(p.reminderAfter > Date.now())}</svg><span class="sr-only">${paymentReminderLabel(p.reminderAfter)}</span></button>` : ''}${canMark ? `<button type="button" class="primary payment-row-action" data-action="mark-payment" data-payer="${esc(p.payerId)}" data-payee="${esc(p.payeeId)}" aria-label="${mine(p) ? '標記已付款' : '管理員標記已付款'}" title="${mine(p) ? '標記已付款' : '管理員標記已付款'}">結清</button>` : ''}</div></div>
      <div class="payment-row-details">${belowMinimum ? '<small class="subtle">未滿 $1，保留餘額，累計後再結清。</small>' : ''}
        <div class="payment-contact" id="${esc(contactId)}" hidden><div class="profile-zelle">${esc(payee?.name || '收款人')} ${zelleMarkup(payee?.zelle, '尚未填寫 Zelle')}</div></div>

      </div>
    </article>`;
  };
  const records = data.records
    .filter((r) => !r.voided_at)
    .sort((a, b) => {
      const related = (p) => p.payer_id === me || p.payee_id === me;
      return Number(related(b)) - Number(related(a));
    });
  return (
    heading +
    overview +
    panel +
    `
    ${me ? `<div class="section-head"><h2>與我有關</h2></div><div class="payment-list payment-transfer-list payment-related-list" role="list" aria-label="與我有關的付款">${myTransfers.map(row).join('')}</div>${!myTransfers.length ? '<div class="empty">目前沒有與你相關的待付款項。</div>' : ''}` : '<div class="balance">選擇玩家後，你的付款與收款會置頂顯示。<button data-action="payment-profile">選擇玩家</button></div>'}
    <div class="section-head"><h2>${me ? '其他待付款項' : '全體轉帳安排'}</h2></div>
    <div class="payment-list payment-transfer-list" role="list" aria-label="其他付款">${others.map(row).join('')}</div>
    ${!data.transfers.length ? '<div class="empty">目前所有款項皆已結清，或尚無已結算牌局。</div>' : !others.length ? '<p class="subtle">沒有其他待付款項。</p>' : ''}
    <div class="section-head">
      <h2>付款紀錄</h2>
      ${
        state.admin
          ? `<button type="button" class="payment-record-add" data-action="record-payment">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke-linecap="round" />
            </svg>
            紀錄付款
          </button>`
          : ''
      }
    </div>
    <div class="payment-list payment-history-list" role="list" aria-label="付款紀錄">${records
      .map(
        (
          r,
        ) => `<article role="listitem" class="payment-row ${r.payer_id === me || r.payee_id === me ? 'payment-mine' : ''}">
      <div class="payment-row-main">
        <div class="payment-parties">${paymentPlayerLink(players.get(r.payer_id) || { id: r.payer_id })}<span aria-label="付款給">→</span>${paymentPlayerLink(players.get(r.payee_id) || { id: r.payee_id })}</div>
        <strong class="payment-amount ${directionClass(r.payer_id, r.payee_id)}">${paymentMoney(r.amount_micros)}</strong>
      </div>
      <div class="payment-row-details">
        <span class="payment-row-status">已付款</span>
        <span>${esc(new Date(r.created_at.replace(' ', 'T') + 'Z').toLocaleString('zh-TW'))} · ${esc(players.get(r.created_by)?.name || '管理員')} 標記</span>
        ${state.admin ? `<button class="danger-text payment-row-action" data-action="void-payment" data-payment="${esc(r.id)}" aria-label="撤銷付款紀錄" title="撤銷付款紀錄">撤銷</button>` : ''}
      </div>
    </article>`,
      )
      .join('')}</div>
    ${!records.length ? '<div class="empty">還沒有已標記的付款紀錄。</div>' : ''}</div>`
  );
}
