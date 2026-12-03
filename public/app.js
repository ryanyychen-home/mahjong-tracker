import { moneyMicros, formatMoney, moneyMarkup } from './money.js';
import { renderSession, scoringFields, pointsFromForm } from './session-ui.js';
import { settledSessions, playerTotals, comparePlayers } from './stats.js';
import { playerNameKey } from './player-name.js';
let state,
  chartPlayers = new Set(),
  initializedChart = false;
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? '').replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const number = (v) => new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 }).format(v);
const points = (v, showLabel = true) =>
  `${showLabel ? (v > 0 ? '贏 ' : v < 0 ? '輸 ' : '持平 ') : ''}${v > 0 ? '+' : v < 0 ? '−' : ''}${number(Math.abs(v) / 100)}`;
const amount = (v, showLabel = true) => /* HTML */ `
  <span class="${v > 0 ? 'positive' : v < 0 ? 'negative' : ''}">${points(v, showLabel)}</span>
`;
const settled = () => settledSessions(state);
const totals = (p) => playerTotals(state, p);
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').style.display = 'block';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => ($('#toast').style.display = 'none'), 6500);
}
async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  );
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
  return data;
}
async function refresh() {
  state = await api('state');
  render();
}
function modal(html) {
  $('#modal-body').innerHTML = html;
  if (!$('#modal').open) $('#modal').showModal();
}
function close() {
  $('#modal').close();
}
function bindForm(id, fn, successMessage = '已儲存。') {
  $(id).addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = e.submitter;
    if (button) button.disabled = true;
    try {
      await fn(new FormData(e.target));
      close();
      await refresh();
      toast(successMessage);
    } catch (err) {
      toast(err.message);
    } finally {
      if (button) button.disabled = false;
    }
  });
}
function profileModal() {
  const choices = (players) =>
    players
      .map(
        (p) => /* HTML */ `
          <button type="button" class="choice" data-select="${p.id}">
            ${esc(p.name)}
            <small>${esc(p.zelle || '尚未填寫 Zelle')}</small>
          </button>
        `,
      )
      .join('');
  modal(/* HTML */ `
    <div class="eyebrow">歡迎來到 Pei了U來 麻將館</div>
    <h2>今天，你是哪位玩家？</h2>
    <p class="muted">選擇後，這個瀏覽器會記住你。玩家姓名與 Zelle 資訊皆公開。</p>
    <div class="profile-modes" role="group" aria-label="玩家身分">
      <button
        type="button"
        data-profile-mode="existing"
        aria-pressed="true"
        aria-controls="existing-profiles"
      >
        選擇現有玩家
      </button>
      <button
        type="button"
        data-profile-mode="new"
        aria-pressed="false"
        aria-controls="new-profile"
      >
        建立新玩家
      </button>
    </div>
    <section id="existing-profiles" aria-label="選擇現有玩家">
      <label for="player-search">搜尋玩家姓名</label>
      <input id="player-search" type="search" placeholder="先找找自己的名字" autocomplete="off" />
      <p id="player-search-status" class="subtle" role="status">
        共 ${state.players.length} 位玩家；建立過的玩家請直接選擇。
      </p>
      <div
        id="player-choices"
        class="profile-list"
        role="region"
        aria-label="現有玩家名單"
        tabindex="0"
      >
        ${choices(state.players) || '<p class="muted">還沒有玩家，點選上方「建立新玩家」開始。</p>'}
      </div>
    </section>
    <section id="new-profile" aria-label="建立新玩家" hidden>
      <p class="subtle">以前建立過玩家嗎？請先到「選擇現有玩家」搜尋，避免重複建立。</p>
      <form id="profile-form">
        <label for="name">姓名 *</label>
        <input
          id="name"
          name="name"
          required
          maxlength="60"
          autocomplete="name"
          aria-describedby="name-feedback"
        />
        <p id="name-feedback" class="subtle" role="status">姓名不可與現有玩家重複。</p>
        <div id="matching-profiles" hidden>
          <p class="subtle">找到相似姓名，看看有沒有你：</p>
          <div id="matching-profile-choices" class="profile-list"></div>
        </div>
        <label for="zelle">Zelle（選填）</label>
        <input id="zelle" name="zelle" placeholder="電話號碼或電子郵件" maxlength="254" />
        <button class="primary">建立並使用此玩家</button>
      </form>
    </section>
  `);
  document.querySelectorAll('[data-profile-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      const existing = button.dataset.profileMode === 'existing';
      $('#existing-profiles').hidden = !existing;
      $('#new-profile').hidden = existing;
      document.querySelectorAll('[data-profile-mode]').forEach((choice) => {
        choice.setAttribute('aria-pressed', String(choice === button));
      });
      $('#modal').scrollTop = 0;
    });
  });
  $('#player-search').addEventListener('input', (event) => {
    const query = playerNameKey(event.target.value);
    const matches = state.players.filter((player) => playerNameKey(player.name).includes(query));
    $('#player-choices').innerHTML =
      choices(matches) || '<p class="muted">找不到符合的玩家，可點選上方「建立新玩家」。</p>';
    $('#player-search-status').textContent = `找到 ${matches.length} 位玩家`;
  });
  bindForm('#profile-form', (data) => api('players', Object.fromEntries(data)));
  $('#name').addEventListener('input', (event) => {
    const input = event.target;
    const key = playerNameKey(input.value);
    const matches = key
      ? state.players.filter((player) => playerNameKey(player.name).includes(key))
      : [];
    const duplicate = matches.some((player) => playerNameKey(player.name) === key);
    const message = duplicate ? '此姓名已被使用，請在上方選擇現有玩家。' : '';
    input.setCustomValidity(message);
    input.setAttribute('aria-invalid', String(duplicate));
    $('#name-feedback').textContent = message || '姓名不可與現有玩家重複。';
    $('#name-feedback').classList.toggle('negative', duplicate);
    $('#matching-profiles').hidden = matches.length === 0;
    $('#matching-profile-choices').innerHTML = choices(matches);
  });
}
function nav(active) {
  return /* HTML */ `
    <nav class="tabs">
      <a href="#home" class="${active === 'home' ? 'selected' : ''}">牌局紀錄</a>
      <a href="#rankings" class="${active === 'rankings' ? 'selected' : ''}">輸贏排行</a>
      <a href="#trend" class="${active === 'trend' ? 'selected' : ''}">輸贏走勢</a>
    </nav>
  `;
}
function sessionCard(s) {
  const sum = s.participants.reduce((a, p) => a + (p.points ?? 0), 0),
    done = s.participants.filter((p) => p.points !== null).length;
  return /* HTML */ `
    <article class="card">
      <div class="card-top">
        <div>
          <p class="eyebrow">${esc(s.date)}</p>
          <h3><a href="#session/${s.id}">${esc(s.title || '日常牌局')}</a></h3>
        </div>
        <span class="badge ${s.status}">${s.status === 'settled' ? '已結算' : '進行中'}</span>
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
          <strong>${s.total_rounds ?? '待確認'}</strong>
        </span>
        <span>
          成績
          <strong>${done} / ${s.participants.length}</strong>
        </span>
        <span>
          點數合計
          <strong>${number(sum / 100)}</strong>
        </span>
      </div>
      <div class="session-foot">
        <div class="avatars">
          ${s.participants
            .slice(0, 6)
            .map(
              (p) => /* HTML */ `
                <span class="avatar" title="${esc(p.name)}">${esc(p.name.slice(0, 1))}</span>
              `,
            )
            .join('') || '<span class="muted">等待玩家加入</span>'}${s.participants.length > 6
            ? /* HTML */ `
                <span>+${s.participants.length - 6}</span>
              `
            : ''}
        </div>
        <a href="#session/${s.id}">
          <button>${s.status === 'settled' ? '查看紀錄' : '進入牌局'} ↗</button>
        </a>
      </div>
    </article>
  `;
}
function home() {
  const active = state.sessions.filter((s) => s.status === 'active').reverse(),
    history = settled().slice().reverse(),
    me = state.players.find((p) => p.id === state.playerId),
    t = me && totals(me);
  const tagline =
    '<span>有<strong class="tagline-win">胡</strong>同享、</span>' +
    '<span>有<strong class="tagline-loss">槍</strong>同擔</span>';
  return /* HTML */ `
    <div class="intro welcome-intro">
      <div>
        <div class="eyebrow">THE MAHJONG JOURNAL</div>
        <h1 class="welcome-heading">${me ? `${esc(me.name)}，上桌了。` : '好牌局，慢慢記。'}</h1>
        <p class="welcome-tagline">${tagline}</p>
      </div>
      ${state.admin ? '<button class="primary" data-action="create">＋ 建立牌局</button>' : ''}
    </div>
    <div class="stats">
      <div class="stat">
        <span>我的累計淨輸贏</span>
        <strong>${t ? moneyMarkup(t.money) : '—'}</strong>
        <small>${t ? points(t.points) + ' 點 · ' : ''}僅計入已結算牌局</small>
      </div>
      <div class="stat">
        <span>我的參與將數</span>
        <strong>
          ${t ? t.rounds : '—'}
          <small>將</small>
        </strong>
        <small>${t ? t.count : 0} 場已結算牌局</small>
      </div>
      <div class="stat">
        <span>進行中的牌局</span>
        <strong>
          ${active.length}
          <small>場</small>
        </strong>
        <small>隨時加入，一起開桌</small>
      </div>
    </div>
    ${nav('home')}
    <div class="section-head">
      <h2>進行中的牌局</h2>
      <span class="subtle">${active.length} 場牌局</span>
    </div>
    <div class="sessions-grid">${active.map(sessionCard).join('')}</div>
    ${!active.length
      ? '<div class="empty">還沒有進行中的牌局。<br>由管理員建立下一場相聚。</div>'
      : ''}
    <div class="section-head">
      <h2>已結算紀錄</h2>
      <span class="subtle">${history.length} 場牌局</span>
    </div>
    <div class="sessions-grid">${history.map(sessionCard).join('')}</div>
    ${!history.length ? '<div class="empty">第一場牌局結算後，紀錄會出現在這裡。</div>' : ''}
  `;
}
function sessionPage(id) {
  return renderSession(
    state.sessions.find((s) => s.id === id),
    state,
    { amount, number },
  );
}
function rankings() {
  const rows = state.players.map(totals).filter((p) => p.rounds > 0);
  const table = (average) => /* HTML */ `
    <div class="card">
      <h2>${average ? '平均每將輸贏排行' : '累計輸贏排行'}</h2>
      ${rows.length
        ? /* HTML */ `
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>名次／玩家</th>
                    <th>${average ? '每將淨輸贏' : '累計淨輸贏'}</th>
                    <th>參與將數</th>
                    <th>累計金額（USD）</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows
                    .slice()
                    .sort(comparePlayers(average))
                    .map(
                      (p, i) => /* HTML */ `
                        <tr>
                          <td>
                            ${i + 1}　
                            <a href="#player/${p.id}">${esc(p.name)}</a>
                          </td>
                          <td>${amount(average ? p.points / p.rounds : p.points, false)}</td>
                          <td>${p.rounds} 將</td>
                          <td>${moneyMarkup(p.money, false)}</td>
                        </tr>
                      `,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>
          `
        : '<div class="empty">尚無已結算的參與紀錄。</div>'}
    </div>
  `;
  return /* HTML */ `
    <div class="eyebrow">A LITTLE FRIENDLY COMPETITION</div>
    <h1>輸贏排行</h1>
    <p class="muted">只看已結算牌局，每一將都算數。平均值顯示至小數點後兩位。</p>
    ${nav('rankings')}${table(false)}${table(true)}
  `;
}
function playerPage(id) {
  const p = state.players.find((p) => p.id === id);
  if (!p) return '<p>找不到玩家。</p>';
  const t = totals(p),
    history = settled()
      .filter((s) => s.participants.some((r) => r.id === id))
      .reverse();
  return /* HTML */ `
    <a href="#rankings" class="subtle">← 返回排行榜</a>
    <h1>${esc(p.name)}</h1>
    <p class="profile-zelle">Zelle：${esc(p.zelle || '尚未填寫')}</p>
    <div class="stats">
      <div class="stat">
        <span>累計淨輸贏</span>
        <strong>${moneyMarkup(t.money)}</strong>
        <small>${points(t.points)} 點</small>
      </div>
      <div class="stat">
        <span>平均每將輸贏</span>
        <strong>${t.rounds ? amount(t.points / t.rounds) : '—'}</strong>
        <small>分母：${t.rounds} 將</small>
      </div>
      <div class="stat">
        <span>已結算牌局</span>
        <strong>
          ${t.count}
          <small>場</small>
        </strong>
      </div>
    </div>
    <h2>牌局歷史</h2>
    ${history.length
      ? history
          .map((s) => {
            const r = s.participants.find((r) => r.id === id);
            return /* HTML */ `
              <a href="#session/${s.id}">
                <article class="card">
                  <div class="card-top">
                    <div>
                      <small>${s.date}</small>
                      <h3>${esc(s.title || '日常牌局')}</h3>
                      <small>參與 ${r.rounds} 將</small>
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
          .join('')
      : '<div class="empty">尚無已結算的參與紀錄，平均值將於首次結算後顯示。</div>'}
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
];
function trend() {
  const players = state.players.map(totals).filter((p) => p.count);
  if (!initializedChart && players.length) {
    players.slice(0, 4).forEach((p) => chartPlayers.add(p.id));
    initializedChart = true;
  }
  const sessions = settled();
  const selected = players.filter((p) => chartPlayers.has(p.id));
  let series = selected.map((p) => {
    let sum = 0;
    return {
      p,
      values: [
        0,
        ...sessions.map((s) => {
          sum += s.participants.find((r) => r.id === p.id)?.points || 0;
          return sum;
        }),
      ],
    };
  });
  const values = series.flatMap((s) => s.values),
    min = Math.min(0, ...values),
    max = Math.max(100, ...values),
    range = max - min || 100,
    x = (i) => 55 + (i * 680) / Math.max(1, sessions.length),
    y = (v) => 220 - ((v - min) * 180) / range;
  return /* HTML */ `
    <div class="eyebrow">EVERY SESSION TELLS A STORY</div>
    <h1>輸贏走勢</h1>
    <p class="muted">已結算牌局後的累計點數。依日期、建立時間、牌局編號固定排序。</p>
    ${nav('trend')}
    <div class="card">
      <h2>累計淨輸贏</h2>
      <div class="legend">
        ${players
          .map(
            (p, i) => /* HTML */ `
              <label>
                <input
                  type="checkbox"
                  data-chart="${p.id}"
                  ${chartPlayers.has(p.id) ? 'checked' : ''}
                />
                ${esc(p.name)} · ${i + 1}
              </label>
            `,
          )
          .join('')}
      </div>
      ${players.length && selected.length
        ? /* HTML */ `
            <svg
              class="chart"
              viewBox="0 0 780 275"
              role="img"
              aria-label="所選玩家的累計淨輸贏走勢"
            >
              <line
                x1="55"
                x2="745"
                y1="${y(0)}"
                y2="${y(0)}"
                class="zero-line"
                stroke-dasharray="4 4"
              />
              <text x="5" y="43">${number(max / 100)}</text>
              <text x="5" y="225">${number(min / 100)}</text>
              ${series
                .map(({ p, values }) => {
                  const i = players.findIndex((v) => v.id === p.id);
                  return /* HTML */ `
                    <polyline
                      points="${values.map((v, n) => `${x(n)},${y(v)}`).join(' ')}"
                      fill="none"
                      stroke="${colors[i % colors.length]}"
                      stroke-width="2.5"
                      stroke-dasharray="${i % 2 ? '6 3' : 'none'}"
                    />
                    ${values
                      .map(
                        (v, n) => /* HTML */ `
                          <circle
                            cx="${x(n)}"
                            cy="${y(v)}"
                            r="3"
                            fill="${colors[i % colors.length]}"
                          >
                            <title>
                              ${esc(p.name)} · ${n ? sessions[n - 1].date : '起點'} · ${points(v)}
                            </title>
                          </circle>
                        `,
                      )
                      .join('')}
                    <text x="${x(values.length - 1) + 6}" y="${y(values.at(-1)) + 4}">
                      ${i + 1}
                    </text>
                  `;
                })
                .join('')}
              <text x="55" y="260">起點</text>
              <text x="735" y="260" text-anchor="end">${sessions.at(-1)?.date || ''}</text>
            </svg>
            <p class="chart-note">線尾編號對應玩家編號；下表提供每場精確數值。</p>
            <div class="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>牌局</th>
                    ${selected
                      .map(
                        (p) => /* HTML */ `
                          <th>${esc(p.name)}</th>
                        `,
                      )
                      .join('')}
                  </tr>
                </thead>
                <tbody>
                  ${sessions
                    .map(
                      (s, i) => /* HTML */ `
                        <tr>
                          <td>
                            <a href="#session/${s.id}">
                              ${s.date}
                              <br />
                              ${esc(s.title || '日常牌局')}
                            </a>
                          </td>
                          ${series
                            .map(
                              (v) => /* HTML */ `
                                <td>${amount(v.values[i + 1])}</td>
                              `,
                            )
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
              ${players.length ? '請選擇想查看的玩家。' : '結算第一場牌局後，就能查看輸贏走勢。'}
            </div>
          `}
    </div>
  `;
}
function render() {
  const path = location.hash.slice(1) || 'home';
  $('#identity').textContent =
    (state.players.find((p) => p.id === state.playerId)?.name || '選擇玩家') +
    (state.playerId ? ' · 切換玩家' : '');
  $('#admin').textContent = state.admin ? '退出管理員模式' : '管理員登入';
  $('#app').innerHTML =
    path === 'home'
      ? home()
      : path === 'rankings'
        ? rankings()
        : path === 'trend'
          ? trend()
          : path.startsWith('session/')
            ? sessionPage(path.split('/')[1])
            : path.startsWith('player/')
              ? playerPage(path.split('/')[1])
              : home();
}
$('#identity').onclick = profileModal;
$('.close').onclick = close;
// Dismiss only a gesture that starts and finishes outside the popup.
// Padding inside the dialog and drags from a form field must stay interactive.
const popup = $('#modal');
let startedOutsidePopup = false;
function outsidePopup(event) {
  const bounds = popup.getBoundingClientRect();
  return (
    event.clientX < bounds.left ||
    event.clientX > bounds.right ||
    event.clientY < bounds.top ||
    event.clientY > bounds.bottom
  );
}
popup.addEventListener('pointerdown', (event) => {
  startedOutsidePopup = event.target === popup && outsidePopup(event);
});
popup.addEventListener('pointercancel', () => {
  startedOutsidePopup = false;
});
popup.addEventListener('close', () => {
  startedOutsidePopup = false;
});
popup.addEventListener('click', (event) => {
  if (startedOutsidePopup && event.target === popup && outsidePopup(event)) close();
  startedOutsidePopup = false;
});
$('#admin').onclick = async () => {
  if (state.admin) {
    try {
      await api('admin/logout', {});
      await refresh();
      toast('已退出管理員模式。');
    } catch (e) {
      toast(e.message);
    }
    return;
  }
  modal(
    '<h2>管理員登入</h2><p class="muted">管理員模式僅授權這個瀏覽器，有效期為 30 天。切換玩家不影響權限。</p><form id="admin-form"><label for="password">管理員密碼</label><input id="password" name="password" type="password" autocomplete="current-password" required><button class="primary">登入</button></form>',
  );
  bindForm('#admin-form', (data) => api('admin/login', { password: data.get('password') }));
};
document.addEventListener('change', (e) => {
  if (e.target.dataset.chart) {
    e.target.checked
      ? chartPlayers.add(e.target.dataset.chart)
      : chartPlayers.delete(e.target.dataset.chart);
    render();
  }
});
document.addEventListener('click', async (e) => {
  const select = e.target.closest('[data-select]');
  if (select) {
    const player = state.players.find((p) => p.id === select.dataset.select);
    if (!player) return;
    modal(/* HTML */ `
      <h2>確認選擇玩家</h2>
      <p>你確定要以這位玩家的身分使用嗎？</p>
      <div class="balance profile-zelle">
        <h3>${esc(player.name)}</h3>
        <p class="subtle">Zelle：${esc(player.zelle || '尚未填寫')}</p>
      </div>
      <form id="confirm-profile-form">
        <button class="primary" type="submit">確認，這是我</button>
        <button id="profile-back" class="profile-back" type="button">返回玩家名單</button>
      </form>
    `);
    $('#profile-back').onclick = profileModal;
    bindForm(
      '#confirm-profile-form',
      () => api('profile', { playerId: player.id }),
      '已切換玩家。',
    );
    return;
  }
  const b = e.target.closest('[data-action]');
  if (!b) return;
  const { action, id, player } = b.dataset,
    s = state.sessions.find((s) => s.id === id);
  try {
    if (action === 'create') {
      modal(/* HTML */ `
        <h2>建立牌局</h2>
        <form id="create-form">
          <label for="date">牌局日期 *</label>
          <input id="date" type="date" name="date" required />
          <label for="title">標題（選填）</label>
          <input id="title" name="title" maxlength="100" placeholder="例如：週末好友局" />
          <label for="total">總將數（選填）</label>
          <input
            id="total"
            name="total"
            type="number"
            min="1"
            max="1000000"
            step="1"
            inputmode="numeric"
          />
          ${scoringFields({}, 'create')}
          <p class="subtle">金額 = 淨輸贏 × 倍率（美元）。牌局中可直接調整。</p>
          <button class="primary">建立牌局</button>
        </form>
      `);
      const d = new Date();
      $('#date').value =
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      bindForm('#create-form', (f) =>
        api('sessions', {
          date: f.get('date'),
          title: f.get('title'),
          totalRounds: f.get('total') ? Number(f.get('total')) : null,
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
      b.disabled = true;
      await api(`sessions/${id}/join`, {});
      await refresh();
      toast('已加入牌局。');
    }
    if (action === 'delete' || action === 'delete-result') {
      const p = s.participants.find((p) => p.id === player);
      modal(/* HTML */ `
        <h2>${action === 'delete' ? '刪除牌局？' : '刪除成績？'}</h2>
        <p>
          ${action === 'delete'
            ? esc(s.title || '日常牌局') + ' · ' + s.date
            : esc(p.name) + ' 的成績'}
        </p>
        <p class="muted">
          ${action === 'delete'
            ? '刪除後此牌局不再顯示，也不計入排行與金額合計。'
            : '刪除後將顯示為尚未填寫，玩家可重新輸入成績。'}
        </p>
        <form id="delete-form">
          <button class="primary danger" type="submit">確認刪除</button>
        </form>
      `);
      bindForm('#delete-form', async () => {
        await api(
          `sessions/${id}/${action}`,
          action === 'delete'
            ? { version: s.version, revision: s.revision }
            : { playerId: player, version: p.result_version },
        );
        if (action === 'delete') location.hash = 'home';
      });
    }
    if (action === 'settle' || action === 'reopen') {
      const warning =
        s.total_rounds &&
        s.participants.reduce((a, p) => a + (p.rounds || 0), 0) !== s.total_rounds * 4;
      modal(/* HTML */ `
        <h2>${action === 'settle' ? '結算牌局' : '重新開放牌局'}？</h2>
        <p class="muted">
          ${action === 'settle'
            ? '結算後，此牌局將計入排行榜。需要修改時，管理員可重新開放。'
            : '本牌局將暫時移出排行榜，玩家也能再次編輯自己的成績。'}
        </p>
        <form id="confirm-form">
          ${action === 'settle' && warning
            ? '<label class="checkbox-label warning"><input name="ack" type="checkbox" required>我已確認這是三人牌局或其他輪替情況，參與將數正確，同意結算。</label>'
            : ''}
          <button class="primary">確認${action === 'settle' ? '結算' : '重新開放'}</button>
        </form>
      `);
      bindForm('#confirm-form', (f) =>
        api(`sessions/${id}/${action}`, { version: s.version, acknowledgeWarning: f.has('ack') }),
      );
    }
  } catch (err) {
    toast(err.message);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener('submit', async (e) => {
  const form = e.target;
  if (!form.matches('[data-result-form],[data-settings-form]')) return;
  e.preventDefault();
  const button = e.submitter;
  if (button) button.disabled = true;
  // Saving one card must not discard unfinished entries in the other cards.
  const drafts = [...document.querySelectorAll('form[data-dirty="true"]')]
    .filter((other) => other !== form)
    .map((other) => ({
      selector: other.dataset.resultForm
        ? `[data-result-form="${other.dataset.resultForm}"][data-player="${other.dataset.player}"]`
        : `[data-settings-form="${other.dataset.settingsForm}"]`,
      version: other.dataset.version,
      fields: [...other.querySelectorAll('input')].map((input) => ({
        name: input.name,
        value: input.value,
        checked: input.checked,
        type: input.type,
      })),
    }));
  try {
    const data = new FormData(form);
    if (form.dataset.resultForm) {
      await api(`sessions/${form.dataset.resultForm}/result`, {
        playerId: form.dataset.player,
        version: Number(form.dataset.version),
        points: pointsFromForm(data),
        rounds: Number(data.get('rounds')),
      });
    } else {
      await api(`sessions/${form.dataset.settingsForm}/settings`, {
        version: Number(form.dataset.version),
        totalRounds: data.get('total') ? Number(data.get('total')) : null,
        finalized: data.has('finalized'),
        base: data.get('base'),
        tai: data.get('tai'),
        multiplier: data.get('multiplier'),
      });
    }
    await refresh();
    for (const draft of drafts) {
      const restored = document.querySelector(draft.selector);
      if (!restored) continue;
      // Retain the original version so a concurrent edit is still rejected.
      restored.dataset.version = draft.version;
      restored.dataset.dirty = 'true';
      for (const field of draft.fields) {
        const input = [...restored.querySelectorAll('input')].find(
          (candidate) =>
            candidate.name === field.name &&
            (field.type !== 'radio' || candidate.value === field.value),
        );
        if (!input) continue;
        if (field.type === 'radio' || field.type === 'checkbox') input.checked = field.checked;
        else input.value = field.value;
      }
      if (restored.dataset.resultForm) updateResultPreview({ target: restored.elements.magnitude });
    }
    toast('已儲存。');
  } catch (error) {
    toast(error.message);
  } finally {
    if (button) button.disabled = false;
  }
});
document.addEventListener('input', updateResultPreview);
document.addEventListener('change', updateResultPreview);
function updateResultPreview(e) {
  const editable = e.target.closest('[data-result-form],[data-settings-form]');
  if (editable) editable.dataset.dirty = 'true';
  const form = e.target.closest('[data-result-form]');
  if (!form) return;
  const zero = form.elements.outcome.value === 'zero';
  form.elements.magnitude.disabled = zero;
  form.elements.magnitude.required = !zero;
  const data = new FormData(form),
    display = form.querySelector('.conversion');
  try {
    const raw = pointsFromForm(data),
      units = Math.round(Number(raw) * 100);
    display.textContent =
      '預計金額：' + formatMoney(moneyMicros(units, Number(form.dataset.multiplier)));
    display.classList.toggle('positive', units > 0);
    display.classList.toggle('negative', units < 0);
  } catch {
    display.textContent = '選擇輸贏並輸入點數，即可預覽實際金額。';
    display.classList.remove('positive', 'negative');
  }
}
window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});
try {
  await refresh();
  if (!state.playerId) profileModal();
} catch (e) {
  $('#app').innerHTML = '<div class="empty">暫時無法載入資料，請重新整理再試。</div>';
  toast(e.message);
}
