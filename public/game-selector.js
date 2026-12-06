import { sessionCompletedGames } from './game-progress.js';

const pageSize = 8;
const gameQuestion = '這次記錄哪幾將？';

// Intervals keep long combined reports compact without rendering every game.
export function toggleGame(ranges, game, checked) {
  const next = [];
  for (const [start, end] of ranges) {
    if (game < start || game > end) next.push([start, end]);
    else {
      if (start < game) next.push([start, game - 1]);
      if (game < end) next.push([game + 1, end]);
    }
  }
  if (checked) next.push([game, game]);
  const merged = [];
  for (const range of next.sort((a, b) => a[0] - b[0])) {
    const previous = merged.at(-1);
    if (previous && range[0] <= previous[1] + 1) previous[1] = Math.max(previous[1], range[1]);
    else merged.push([...range]);
  }
  return merged;
}

export function selectedGameRange(ranges) {
  if (!ranges.length) throw new Error('請點選這次要記錄的將數。');
  if (ranges.length !== 1) throw new Error('請選擇連續的將數；休息前後的成績請分開記錄。');
  return { startGame: ranges[0][0], endGame: ranges[0][1] };
}

function availableGames(occupied, completed, editing, limit) {
  const locked = completed.flatMap(([start, end]) => {
    if (!editing || end < editing[0] || start > editing[1]) return [[start, end]];
    return [
      [start, editing[0] - 1],
      [editing[1] + 1, end],
    ].filter(([first, last]) => first <= last);
  });
  const blocked = [...occupied, ...locked].sort((a, b) => a[0] - b[0]);
  const available = [];
  let next = 1;
  for (const [start, end] of blocked) {
    if (start > limit) break;
    if (start > next) available.push([next, start - 1]);
    next = Math.max(next, end + 1);
  }
  if (next <= limit) available.push([next, limit]);
  return available;
}

function choices(ranges, occupied, available, limit, page) {
  const start = page * pageSize + 1;
  const end = Math.min(limit, start + pageSize - 1);
  const label = ranges.map(([a, b]) => (a === b ? `第 ${a} 將` : `第 ${a}–${b} 將`)).join('、');
  const count = ranges.reduce((sum, [a, b]) => sum + b - a + 1, 0);
  const allSelected =
    ranges.length === available.length &&
    ranges.every(([a, b], i) => a === available[i][0] && b === available[i][1]);
  return /* HTML */ `
    <div class="game-selector-heading">
      <span>${gameQuestion}</span>
      ${available.length
        ? `<label class="game-select-all">
            <input type="checkbox" data-game-all ${allSelected ? 'checked' : ''} />
            <span>全選</span>
          </label>`
        : ''}
    </div>
    <div class="game-choice-grid">
      ${Array.from({ length: end - start + 1 }, (_, offset) => {
        const game = start + offset;
        const disabled = !available.some(([a, b]) => a <= game && game <= b);
        const checked = ranges.some(([a, b]) => a <= game && game <= b);
        const recorded = occupied.some(([a, b]) => a <= game && game <= b);
        return /* HTML */ `
          <label class="game-choice">
            <input
              type="checkbox"
              name="selectedGame"
              value="${game}"
              data-game-choice
              ${checked ? 'checked' : ''}
              ${disabled ? 'disabled' : ''}
            />
            <span>
              第 ${game} 將${disabled ? `<small>${recorded ? '已記錄' : '已完成'}</small>` : ''}
            </span>
          </label>
        `;
      }).join('')}
    </div>
    ${limit > pageSize
      ? /* HTML */ `
          <div class="game-choice-pages">
            <button
              type="button"
              data-game-page="${page - 1}"
              aria-label="前八將"
              ${page === 0 ? 'disabled' : ''}
            >
              ←
            </button>
            <span>${start}–${end} 將</span>
            <button
              type="button"
              data-game-page="${page + 1}"
              aria-label="後八將"
              ${end === limit ? 'disabled' : ''}
            >
              →
            </button>
          </div>
        `
      : ''}
    <p class="game-choice-summary" aria-live="polite" ${count ? '' : 'hidden'}>
      ${count ? `已選 ${label} · 共 ${count} 將` : ''}
    </p>
    <p class="field-warning" role="alert" ${ranges.length > 1 ? '' : 'hidden'}>
      請選擇連續的將數；休息前後的成績請分開記錄。
    </p>
  `;
}

export function gameSelector(session, participant) {
  const limit = session.total_rounds ?? 1;
  const ranges =
    participant.entry_id && participant.start_game && participant.end_game
      ? [[participant.start_game, participant.end_game]]
      : [];
  const occupied = (participant.entries || [])
    .filter((e) => e.id !== participant.entry_id)
    .map((e) => [e.start_game, e.end_game]);
  const completed = sessionCompletedGames(session);
  const editing = ranges[0] || null;
  const available = availableGames(occupied, completed, editing, limit);
  const page = Math.floor((Math.min(limit, participant.start_game || 1) - 1) / pageSize);
  return /* HTML */ `
    <fieldset
      class="game-selector"
      aria-label="${gameQuestion}"
      data-game-selector
      data-limit="${limit}"
      data-page="${page}"
      data-selected="${JSON.stringify(ranges)}"
      data-occupied="${JSON.stringify(occupied)}"
      data-available="${JSON.stringify(available)}"
    >
      <div data-game-choices>${choices(ranges, occupied, available, limit, page)}</div>
    </fieldset>
  `;
}

export function handleGameSelection(event) {
  const choice = event.type === 'change' && event.target.closest('[data-game-choice]');
  const pager = event.type === 'click' && event.target.closest('[data-game-page]');
  const selectAll = event.type === 'change' && event.target.closest('[data-game-all]');
  if (!choice && !pager && !selectAll) return;
  const fieldset = (choice || pager || selectAll).closest('[data-game-selector]');
  if (choice || selectAll) fieldset.closest('form').dataset.dirty = 'true';
  const available = JSON.parse(fieldset.dataset.available);
  let ranges = JSON.parse(fieldset.dataset.selected);
  const limit = Number(fieldset.dataset.limit);
  const page = pager
    ? Math.max(0, Math.min(Math.ceil(limit / pageSize) - 1, Number(pager.dataset.gamePage)))
    : Number(fieldset.dataset.page);
  if (choice) ranges = toggleGame(ranges, Number(choice.value), choice.checked);
  if (selectAll) ranges = selectAll.checked ? available : [];
  fieldset.dataset.selected = JSON.stringify(ranges);
  fieldset.dataset.page = String(page);
  fieldset.querySelector('[data-game-choices]').innerHTML = choices(
    ranges,
    JSON.parse(fieldset.dataset.occupied),
    available,
    limit,
    page,
  );
  if (choice) fieldset.querySelector(`[data-game-choice][value="${choice.value}"]`)?.focus();
  if (selectAll) fieldset.querySelector('[data-game-all]')?.focus();
}

export function gameRangeFromForm(form) {
  return selectedGameRange(JSON.parse(form.querySelector('[data-game-selector]').dataset.selected));
}
