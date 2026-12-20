import { escapeHtml as esc, playerTitle } from './ui.js';
import { playerNameKey } from './player-name.js';
import { searchPlayers } from './player-search.js';

function lineSample(index, { colors, dash }) {
  const color = colors[index % colors.length];
  return `<svg class="legend-line" viewBox="0 0 40 12" aria-hidden="true">
    <line x1="1" x2="39" y1="6" y2="6" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${dash(index)}"/>
    <circle cx="20" cy="6" r="2.5" fill="${color}"/>
  </svg>`;
}

export function chartPlayerOptions(players, selected, style, query = '') {
  const key = playerNameKey(query);
  const groups = searchPlayers(players, query);
  const indices = new Map(players.map((player, index) => [player.id, index]));
  const matchedIds = new Set(
    [...groups.exact, ...groups.partial, ...groups.approximate].map((p) => p.id),
  );
  const row = (player) => `<label class="chart-picker-row">
      <span class="chart-choice">
        <input type="checkbox" data-picker-player="${esc(player.id)}" aria-label="${esc(player.name)}" ${selected.has(player.id) ? 'checked' : ''}/>
        <svg viewBox="0 0 18 18" aria-hidden="true"><path d="m4 9 3 3 7-7"/></svg>
      </span>
      ${lineSample(indices.get(player.id), style)}
      <span>${esc(player.name)}${playerTitle(player)}</span>
    </label>`;
  const rows = (group) =>
    (key
      ? [...group.filter((p) => !selected.has(p.id)), ...group.filter((p) => selected.has(p.id))]
      : group
    )
      .map(row)
      .join('');
  const matches =
    rows(groups.exact) +
    rows(groups.partial) +
    (groups.approximate.length
      ? `<p class="chart-picker-group">相近姓名</p>${rows(groups.approximate)}`
      : '');
  const others = players.filter((p) => selected.has(p.id) && !matchedIds.has(p.id));
  return (
    (matches || '<p class="subtle">找不到符合的玩家。</p>') +
    (others.length ? `<p class="chart-picker-group">已選取</p>${others.map(row).join('')}` : '')
  );
}

export function chartPlayerSelector(players, selected, style) {
  const chips = players.flatMap((player, index) =>
    selected.has(player.id)
      ? [
          `<span class="chart-player-chip">${lineSample(index, style)}${esc(player.name)}${playerTitle(player)}</span>`,
        ]
      : [],
  );
  return `<div class="chart-player-selector">
    <button type="button" class="chart-picker-open" data-open-chart-picker aria-haspopup="dialog" ${players.length ? '' : 'disabled'}>
      選擇玩家（${chips.length}） <span aria-hidden="true">⌄</span>
    </button>
    <div class="chart-player-chips">${chips.slice(0, 6).join('')}${chips.length > 6 ? `<small>＋${chips.length - 6}</small>` : ''}</div>
  </div>`;
}

export function chartPlayerPicker(players, selected, style) {
  return `<div class="chart-picker" data-chart-picker>
    <div class="chart-picker-heading"><h2 id="chart-picker-title">選擇玩家</h2><button type="button" data-picker-cancel autofocus>取消</button></div>
    <label class="sr-only" for="chart-picker-search">搜尋玩家</label>
    <input type="search" id="chart-picker-search" placeholder="搜尋玩家" autocomplete="off"/>
    <div class="chart-selector-tools">
      <label><span class="chart-choice">
        <input type="checkbox" data-picker-all aria-label="全選玩家"/>
        <svg viewBox="0 0 18 18" aria-hidden="true"><path class="all-check" d="m4 9 3 3 7-7"/><path class="all-mixed" d="M4 9h10"/></svg>
      </span>全選</label>
      <span data-picker-count aria-live="polite"></span>
    </div>
    <div class="chart-picker-list" data-picker-list role="group" aria-label="玩家名單">${chartPlayerOptions(players, selected, style)}</div>
    <button type="button" class="primary chart-picker-apply" data-picker-apply>完成（${selected.size}）</button>
  </div>`;
}

export function bindChartPlayerPicker(picker, players, selected, style, { cancel, apply }) {
  const draft = new Set(
    players.filter((player) => selected.has(player.id)).map((player) => player.id),
  );
  const search = picker.querySelector('#chart-picker-search');
  const list = picker.querySelector('[data-picker-list]');
  const all = picker.querySelector('[data-picker-all]');
  const done = picker.querySelector('[data-picker-apply]');
  const count = picker.querySelector('[data-picker-count]');
  const updateList = () => {
    list.innerHTML = chartPlayerOptions(players, draft, style, search.value);
  };
  const updateCount = () => {
    all.checked = draft.size === players.length && players.length > 0;
    all.indeterminate = draft.size > 0 && draft.size < players.length;
    count.textContent = `已選 ${draft.size} 人`;
    done.textContent = `完成（${draft.size}）`;
  };
  search.addEventListener('input', () => {
    updateList();
    list.scrollTop = 0;
  });
  picker.addEventListener('change', ({ target }) => {
    if (target === all) {
      draft.clear();
      if (all.checked) for (const player of players) draft.add(player.id);
      updateList();
    } else if (target.matches('[data-picker-player]')) {
      if (target.checked) draft.add(target.dataset.pickerPlayer);
      else draft.delete(target.dataset.pickerPlayer);
      if (playerNameKey(search.value)) {
        const restoreFocus = target.ownerDocument.activeElement === target;
        updateList();
        if (restoreFocus) {
          const replacement = Array.from(list.querySelectorAll('[data-picker-player]')).find(
            (item) => item.dataset.pickerPlayer === target.dataset.pickerPlayer,
          );
          (replacement || all).focus({ preventScroll: true });
        }
      }
    }
    updateCount();
  });
  picker.querySelector('[data-picker-cancel]').addEventListener('click', cancel);
  done.addEventListener('click', () => apply(draft));
  updateCount();
}
