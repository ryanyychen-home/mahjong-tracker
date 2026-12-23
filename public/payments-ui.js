import { escapeHtml as esc, playerLink } from './ui.js';
import { formatMoney } from './money.js';
import { comparePlayerNames } from './player-name.js';
import { zelleMarkup } from './zelle.js';

const paymentPlayerLink = (player) => playerLink(player, { showTitle: false });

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
    '<h1 class="sr-only">付款與收款</h1>' +
    `<div class="ranking-tabs payment-tabs" data-page-subtabs role="tablist" aria-label="款項檢視">${[
      ['balances', '帳本'],
      ['plan', '轉帳安排'],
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
    const canMark = state.admin || p.payerId === me;
    return `<article role="listitem" class="payment-row ${mine(p) ? 'payment-mine' : ''}">
      <div class="payment-row-main"><div class="payment-parties">${paymentPlayerLink(payer || { id: p.payerId })}<span aria-label="付款給">→</span>${paymentPlayerLink(payee || { id: p.payeeId })}</div><strong class="payment-amount ${directionClass(p.payerId, p.payeeId)}">${paymentMoney(p.amountMicros)}</strong></div>
      <div class="payment-row-details">
        <span class="payment-row-status">${p.payerId === me ? '你需要付款' : p.payeeId === me ? '你將收到' : '待付款'}</span>
        <span class="profile-zelle">Zelle：${zelleMarkup(payee?.zelle, '尚未填寫，請與收款人確認')}</span>
        ${p.payeeId === me ? `<button type="button" class="payment-reminder" data-action="remind-payment" data-payer="${esc(p.payerId)}" aria-label="提醒 ${esc(payer?.name || '付款人')} 結清款項" title="${p.reminderAfter > Date.now() ? '24 小時內已提醒' : '提醒付款'}" ${p.reminderAfter > Date.now() ? 'disabled' : ''}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : ''}
        ${canMark ? `<button class="primary payment-row-action" data-action="mark-payment" data-payer="${esc(p.payerId)}" data-payee="${esc(p.payeeId)}">${p.payerId === me ? '標記已付款' : '管理員標記已付款'}</button>` : ''}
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
    ${me ? `<div class="section-head"><h2>與我有關</h2></div><div class="payment-list" role="list" aria-label="與我有關的付款">${myTransfers.map(row).join('')}</div>${!myTransfers.length ? '<div class="empty">目前沒有與你相關的待付款項。</div>' : ''}` : '<div class="balance">選擇玩家後，你的付款與收款會置頂顯示。<button data-action="payment-profile">選擇玩家</button></div>'}
    <div class="section-head"><h2>${me ? '其他待付款項' : '全體轉帳安排'}</h2></div>
    <div class="payment-list" role="list" aria-label="其他付款">${others.map(row).join('')}</div>
    ${!data.transfers.length ? '<div class="empty">目前所有款項皆已結清，或尚無已結算牌局。</div>' : !others.length ? '<p class="subtle">沒有其他待付款項。</p>' : ''}
    <div class="section-head">
      <h2>付款紀錄</h2>
      ${
        state.admin
          ? `<button type="button" class="payment-record-add" data-action="record-payment">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" stroke-linecap="round" />
            </svg>
            記錄既有付款
          </button>`
          : ''
      }
    </div>
    <div class="payment-list" role="list" aria-label="付款紀錄">${records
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
        ${state.admin ? `<button class="danger-text payment-row-action" data-action="void-payment" data-payment="${esc(r.id)}">撤銷付款標記</button>` : ''}
      </div>
    </article>`,
      )
      .join('')}</div>
    ${!records.length ? '<div class="empty">還沒有已標記的付款紀錄。</div>' : ''}</div>`
  );
}
