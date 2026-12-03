import { formatMoney } from './money.js';

const esc = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const paymentMoney = (value) => formatMoney(BigInt(value), false).replace(/^[+−]/, '');
export function renderPayments(data, state, { loading = false, error = '' } = {}) {
  const heading = '<h1 class="sr-only">付款與收款</h1>';
  if (!data)
    return (
      heading +
      `<div class="empty" role="status">${error ? esc(error) : loading ? '正在計算最少付款方案…' : '正在載入付款資料…'}</div>`
    );
  const players = new Map(data.players.map((p) => [p.id, p]));
  const me = state.playerId;
  const mine = (p) => p.payerId === me || p.payeeId === me;
  const balance = data.balances.find((p) => p.id === me);
  const remaining = BigInt(balance?.remainingMicros || 0);
  const myTransfers = me ? data.transfers.filter(mine) : [];
  const others = me ? data.transfers.filter((p) => !mine(p)) : data.transfers;
  const card = (p) => {
    const payer = players.get(p.payerId),
      payee = players.get(p.payeeId);
    const canMark = state.admin || p.payerId === me;
    return `<article class="payment-card ${mine(p) ? 'payment-mine' : ''}">
      <div class="payment-card-top"><span class="badge">${p.payerId === me ? '你需要付款' : p.payeeId === me ? '你將收到' : '待付款'}</span><strong class="payment-amount">${paymentMoney(p.amountMicros)}</strong></div>
      <div class="payment-parties"><a href="/players/${esc(p.payerId)}">${esc(payer?.name)}</a><span aria-label="付款給">→</span><a href="/players/${esc(p.payeeId)}">${esc(payee?.name)}</a></div>
      <p class="subtle profile-zelle">收款人 Zelle：${esc(payee?.zelle || '尚未填寫，請與收款人確認')}</p>
      ${canMark ? `<button class="primary" data-action="mark-payment" data-payer="${esc(p.payerId)}" data-payee="${esc(p.payeeId)}">${p.payerId === me ? '標記為已付款' : '管理員標記已付款'}</button>` : '<p class="subtle">等待付款人標記為已付款。</p>'}
    </article>`;
  };
  const records = data.records.slice().sort((a, b) => {
    const related = (p) => p.payer_id === me || p.payee_id === me;
    return Number(related(b)) - Number(related(a));
  });
  return (
    heading +
    `
    <section class="payment-overview" aria-label="付款摘要">
      <div><span>我的待${remaining < 0n ? '付' : '收'}金額</span><strong>${me ? paymentMoney(remaining) : '—'}</strong><small>${!me ? '選擇玩家後查看個人款項' : remaining === 0n ? '目前無待付或待收款項' : remaining < 0n ? '付款後再標記完成' : '由付款人標記付款狀態'}</small></div>
    </section>
    <p class="subtle">此處只記錄付款狀態。標記不會實際轉帳，也不會改變牌局成績。每次標記或牌局更正後，剩餘方案會重新計算。</p>
    ${me ? `<div class="section-head"><h2>與我有關</h2></div><div class="payment-grid">${myTransfers.map(card).join('')}</div>${!myTransfers.length ? '<div class="empty">目前沒有與你相關的待付款項。</div>' : ''}` : '<div class="balance">選擇玩家後，你的付款與收款會置頂顯示。<button data-action="payment-profile">選擇玩家</button></div>'}
    <div class="section-head"><h2>${me ? '其他待付款項' : '全體付款方案'}</h2></div>
    <div class="payment-grid">${others.map(card).join('')}</div>
    ${!data.transfers.length ? '<div class="empty">目前所有款項皆已結清，或尚無已結算牌局。</div>' : !others.length ? '<p class="subtle">沒有其他待付款項。</p>' : ''}
    <div class="section-head"><h2>付款紀錄</h2></div>
    <div class="payment-grid">${records
      .map(
        (
          r,
        ) => `<article class="payment-card ${r.payer_id === me || r.payee_id === me ? 'payment-mine' : ''}">
      <div class="payment-card-top"><span class="badge ${r.voided_at ? 'settled' : ''}">${r.voided_at ? '已撤銷' : '已付款'}</span><strong>${paymentMoney(r.amount_micros)}</strong></div>
      <p>${esc(players.get(r.payer_id)?.name)} → ${esc(players.get(r.payee_id)?.name)}</p>
      <p class="subtle">${esc(new Date(r.created_at.replace(' ', 'T') + 'Z').toLocaleString('zh-TW'))} · ${esc(players.get(r.created_by)?.name || '管理員')} 標記</p>
      ${r.voided_at ? '<p class="subtle">此紀錄已撤銷，款項已重新計入付款方案。</p>' : state.admin ? `<button class="danger-text" data-action="void-payment" data-payment="${esc(r.id)}">撤銷付款標記</button>` : ''}
    </article>`,
      )
      .join('')}</div>
    ${!records.length ? '<div class="empty">還沒有已標記的付款紀錄。</div>' : ''}`
  );
}
