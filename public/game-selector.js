import { sessionCompletedGames } from './game-progress.js';

const pageSize = 8;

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

function choices(ranges, occupied, completed, editing, limit, page) {
  const start = page * pageSize + 1;
  const end = Math.min(limit, start + pageSize - 1);
  const label = ranges.map(([a, b]) => (a === b ? `第 ${a} 將` : `第 ${a}–${b} 將`)).join('、');
  const count = ranges.reduce((sum, [a, b]) => sum + b - a + 1, 0);
  return `<div class="game-choice-grid">${Array.from({ length: end - start + 1 }, (_, i) => {
    const game = start + i;
    const recorded = occupied.some(([a, b]) => a <= game && game <= b);
    const finished =
      completed.some(([a, b]) => a <= game && game <= b) &&
      !(editing && editing[0] <= game && game <= editing[1]);
    const disabled = recorded || finished;
    const checked = ranges.some(([a, b]) => a <= game && game <= b);
    return `<label class="game-choice"><input type="checkbox" name="selectedGame" value="${game}" data-game-choice ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}/><span>第 ${game} 將${disabled ? `<small>${recorded ? '已記錄' : '已完成'}</small>` : ''}</span></label>`;
  }).join('')}</div>
    ${limit > pageSize ? `<div class="game-choice-pages"><button type="button" data-game-page="${page - 1}" aria-label="前八將" ${page === 0 ? 'disabled' : ''}>←</button><span>${start}–${end} 將</span><button type="button" data-game-page="${page + 1}" aria-label="後八將" ${end === limit ? 'disabled' : ''}>→</button></div>` : ''}
    <p class="game-choice-summary" aria-live="polite">${count ? `已選 ${label} · 共 ${count} 將` : '請選擇要記錄的將數'}</p>
    <p class="field-warning" role="alert" ${ranges.length > 1 ? '' : 'hidden'}>請選擇連續的將數；休息前後的成績請分開記錄。</p>`;
}

export function gameSelector(session, participant) {
  const limit = session.total_rounds || 1000000;
  const ranges =
    participant.entry_id && participant.start_game && participant.end_game
      ? [[participant.start_game, participant.end_game]]
      : [];
  const occupied = (participant.entries || [])
    .filter((e) => e.id !== participant.entry_id)
    .map((e) => [e.start_game, e.end_game]);
  const completed = sessionCompletedGames(session);
  const editing = ranges[0] || null;
  const page = Math.floor((Math.min(limit, participant.start_game || 1) - 1) / pageSize);
  return `<fieldset class="game-selector" data-game-selector data-limit="${limit}" data-page="${page}" data-selected="${JSON.stringify(ranges)}" data-occupied="${JSON.stringify(occupied)}" data-completed="${JSON.stringify(completed)}" data-editing="${JSON.stringify(editing)}">
    <legend>這次記錄哪幾將？</legend>
    <p class="game-choice-hint">點選實際參與的將數，可複選連續將數。四人填寫後，該將即完成。</p>
    <div data-game-choices>${choices(ranges, occupied, completed, editing, limit, page)}</div>
  </fieldset>`;
}

export function handleGameSelection(event) {
  const choice = event.target.closest('[data-game-choice]');
  const pager = event.target.closest('[data-game-page]');
  if (!(event.type === 'change' && choice) && !(event.type === 'click' && pager)) return;
  const fieldset = (choice || pager).closest('[data-game-selector]');
  if (choice) fieldset.closest('form').dataset.dirty = 'true';
  let ranges = JSON.parse(fieldset.dataset.selected);
  if (choice) ranges = toggleGame(ranges, Number(choice.value), choice.checked);
  const limit = Number(fieldset.dataset.limit);
  const page = pager
    ? Math.max(0, Math.min(Math.ceil(limit / pageSize) - 1, Number(pager.dataset.gamePage)))
    : Number(fieldset.dataset.page);
  fieldset.dataset.selected = JSON.stringify(ranges);
  fieldset.dataset.page = String(page);
  fieldset.querySelector('[data-game-choices]').innerHTML = choices(
    ranges,
    JSON.parse(fieldset.dataset.occupied),
    JSON.parse(fieldset.dataset.completed || '[]'),
    JSON.parse(fieldset.dataset.editing || 'null'),
    limit,
    page,
  );
  if (choice) fieldset.querySelector(`[data-game-choice][value="${choice.value}"]`)?.focus();
}

export function gameRangeFromForm(form) {
  return selectedGameRange(JSON.parse(form.querySelector('[data-game-selector]').dataset.selected));
}
