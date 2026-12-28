import { sessionCompletedGames } from './game-progress.js';
import { escapeHtml as esc } from './ui.js';

const controllers = new WeakMap();
const GAP = 8;
const PEEK = 18;
const PAGE = 4;

export function gameChoiceGeometry(width, count) {
  const peek = count > PAGE ? PEEK : 0;
  const stride = (width - peek * 2 + (peek ? 0 : GAP)) / Math.max(1, Math.min(PAGE, count));
  const logicalWidth = Math.max(width, count * stride - GAP);
  // Keep even extremely long imported sessions within browser layout limits.
  const physicalWidth = Math.min(logicalWidth, 8_000_000);
  return {
    width,
    count,
    peek,
    stride,
    chip: stride - GAP,
    logicalWidth,
    physicalWidth,
    max: Math.max(0, logicalWidth - width),
    scale: physicalWidth > width ? (logicalWidth - width) / (physicalWidth - width) : 1,
  };
}

export function gameChoiceScrollTarget(offset, direction, geometry) {
  const firstFull = Math.max(0, Math.ceil((offset - 0.75) / geometry.stride));
  const index = Math.max(0, Math.min(geometry.count - 1, firstFull + direction * PAGE));
  return Math.max(0, Math.min(geometry.max, index ? index * geometry.stride - geometry.peek : 0));
}

export function mountGameChoiceScroll(
  fieldset,
  renderItems,
  win = fieldset.ownerDocument.defaultView,
) {
  const viewport = fieldset.querySelector('[data-game-viewport]');
  const track = fieldset.querySelector('[data-game-track]');
  let geometry,
    first = -1,
    last = -1,
    frame = 0;
  const count = Number(fieldset.dataset.gameCount);
  const update = () => {
    frame = 0;
    if (!geometry) return;
    const native = Math.max(
      0,
      Math.min(geometry.physicalWidth - geometry.width, viewport.scrollLeft),
    );
    const offset = native * geometry.scale;
    const start = Math.max(0, Math.floor(offset / geometry.stride) - 4);
    const end = Math.min(count, start + 14);
    if (start !== first || end !== last) {
      const focused = track.querySelector(':focus')?.value;
      track.innerHTML = renderItems(fieldset, start, end - start);
      first = start;
      last = end;
      if (focused)
        track
          .querySelector(`[data-game-choice][value="${focused}"]`)
          ?.focus({ preventScroll: true });
    }
    for (const label of track.querySelectorAll('[data-game-index]')) {
      label.style.left = `${Number(label.dataset.gameIndex) * geometry.stride - offset + native}px`;
      label.style.width = `${geometry.chip}px`;
    }
    const previous = fieldset.querySelector('[data-game-scroll="-1"]');
    const next = fieldset.querySelector('[data-game-scroll="1"]');
    if (previous) previous.disabled = offset <= 1;
    if (next) next.disabled = offset >= geometry.max - 1;
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(update);
  };
  const resize = () => {
    const width = viewport.clientWidth;
    if (!width || geometry?.width === width) return;
    const oldOffset = geometry ? Math.max(0, viewport.scrollLeft * geometry.scale) : 0;
    const index = geometry
      ? oldOffset
        ? (oldOffset + geometry.peek) / geometry.stride
        : 0
      : Number(fieldset.dataset.gameFirst);
    geometry = gameChoiceGeometry(width, count);
    track.style.width = `${geometry.physicalWidth}px`;
    first = -1;
    last = -1;
    if (frame) win.cancelAnimationFrame(frame);
    viewport.scrollLeft =
      Math.min(geometry.max, Math.max(0, index * geometry.stride - (index ? geometry.peek : 0))) /
      geometry.scale;
    update();
  };
  const scroll = (direction) => {
    resize();
    if (!geometry) return;
    const offset = Math.max(0, viewport.scrollLeft * geometry.scale);
    viewport.scrollTo({
      left: gameChoiceScrollTarget(offset, direction, geometry) / geometry.scale,
      behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  };
  const keydown = (event) => {
    if (event.target !== viewport || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    scroll(event.key === 'ArrowLeft' ? -1 : 1);
  };
  viewport.addEventListener('scroll', schedule, { passive: true });
  viewport.addEventListener('keydown', keydown);
  const observer = new win.ResizeObserver(resize);
  observer.observe(viewport);
  resize();
  const control = {
    scroll,
    dispose() {
      observer.disconnect();
      win.cancelAnimationFrame(frame);
      viewport.removeEventListener('scroll', schedule);
      viewport.removeEventListener('keydown', keydown);
      controllers.delete(fieldset);
    },
  };
  controllers.set(fieldset, control);
  return control;
}

export function scrollGameChoices(fieldset, direction) {
  controllers.get(fieldset)?.scroll(direction);
}

export function enableGameChoiceScrolling(root, renderItems) {
  const doc = root.nodeType === 9 ? root : root.ownerDocument;
  const win = doc.defaultView;
  const active = new Map();
  const refresh = () => {
    for (const [fieldset, control] of active)
      if (!fieldset.isConnected) {
        control.dispose();
        active.delete(fieldset);
      }
    for (const fieldset of root.querySelectorAll('[data-game-selector]')) {
      if (!active.has(fieldset))
        active.set(fieldset, mountGameChoiceScroll(fieldset, renderItems, win));
    }
  };
  const observer = new win.MutationObserver(refresh);
  observer.observe(root, { childList: true, subtree: true });
  refresh();
  return () => {
    observer.disconnect();
    for (const control of active.values()) control.dispose();
    active.clear();
  };
}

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

const rangeCount = (ranges) => ranges.reduce((n, [a, b]) => n + b - a + 1, 0);
function gamesFromIndex(visible, first, count) {
  const games = [];
  let skip = first;
  for (const [start, end] of visible) {
    const size = end - start + 1;
    if (skip >= size) {
      skip -= size;
      continue;
    }
    for (let game = start + skip; game <= end && games.length < count; game++) games.push(game);
    skip = 0;
    if (games.length === count) break;
  }
  return games;
}
function indexOfGame(visible, game) {
  let before = 0;
  for (const [start, end] of visible) {
    if (game <= end) return before + Math.max(0, game - start);
    before += end - start + 1;
  }
  return Math.max(0, before - 1);
}
function choiceItems(ranges, occupied, available, visible, first, count) {
  return gamesFromIndex(visible, first, count)
    .map((game, offset) => {
      const disabled = !available.some(([a, b]) => a <= game && game <= b);
      const checked = ranges.some(([a, b]) => a <= game && game <= b);
      return `<label class="game-choice" data-game-index="${first + offset}" title="第 ${game} 將">
      <input type="checkbox" name="selectedGame" value="${game}" data-game-choice aria-label="第 ${game} 將" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}/>
      <span>${game} 將${disabled ? '<small>已記錄</small>' : ''}</span>
    </label>`;
    })
    .join('');
}
function liveChoiceItems(fieldset, first, count) {
  return choiceItems(
    JSON.parse(fieldset.dataset.selected),
    JSON.parse(fieldset.dataset.occupied),
    JSON.parse(fieldset.dataset.available),
    JSON.parse(fieldset.dataset.visible),
    first,
    count,
  );
}
export function enableGameSelectorScrolling(root = document) {
  return enableGameChoiceScrolling(root, liveChoiceItems);
}
function selectionFeedback(ranges, available) {
  const count = rangeCount(ranges);
  const label = ranges.map(([a, b]) => (a === b ? `第 ${a} 將` : `第 ${a}–${b} 將`)).join('、');
  const allSelected =
    ranges.length === available.length &&
    ranges.every(([a, b], i) => a === available[i][0] && b === available[i][1]);
  return { count, label, allSelected };
}
function choices(ranges, occupied, available, visible, first, circlesId, expanded) {
  const total = rangeCount(visible);
  const { count, label, allSelected } = selectionFeedback(ranges, available);
  return `<div class="game-selector-heading">
    <span data-game-selection-label>${count ? `已選 ${count} 將` : '記錄將數'}</span>
    <div class="game-selector-actions">
      ${
        total > PAGE
          ? `<div class="game-choice-pages">
        <button type="button" data-game-scroll="-1" aria-label="前四將" ${first === 0 ? 'disabled' : ''}>←</button>
        <button type="button" data-game-scroll="1" aria-label="後四將">→</button>
      </div>`
          : ''
      }
      ${available.length ? `<label class="game-select-all"><input type="checkbox" data-game-all ${allSelected ? 'checked' : ''}/><span>全選</span></label>` : ''}
    </div>
  </div>
  <div class="game-choice-grid" data-game-viewport role="region" aria-label="將數選擇，左右滑動查看更多" tabindex="0" ${total ? '' : 'hidden'}>
    <div class="game-choice-track" data-game-track>${choiceItems(ranges, occupied, available, visible, Math.max(0, first - 4), 12)}</div>
  </div>
  ${
    available.length
      ? `<div class="game-substitution-actions">
    <label class="game-substitution-toggle" data-game-substitution>
      合打一將？
      <input type="checkbox" data-game-substitution-checkbox aria-controls="${circlesId}" aria-expanded="${expanded}" aria-disabled="${count > 1}" aria-describedby="${circlesId}-feedback" ${expanded ? 'checked' : ''}/>
    </label>
    <p id="${circlesId}-feedback" class="game-substitution-feedback" data-game-substitution-feedback role="status" aria-live="polite" hidden></p>
  </div>`
      : ''
  }
  ${!total ? '<p class="subtle game-choice-empty">所有將數皆已完成。需更正時請編輯原紀錄。</p>' : ''}
  <p class="game-choice-summary" aria-live="polite" ${count ? '' : 'hidden'}>${count ? `已選 ${label} · 共 ${count} 將` : ''}</p>
  <p class="field-warning" data-game-continuity role="alert" ${ranges.length > 1 ? '' : 'hidden'}>請選擇連續的將數；休息前後的成績請分開記錄。</p>`;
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
  const visible = availableGames([], completed, editing, limit);
  const first = indexOfGame(
    visible,
    participant.entry_id ? participant.start_game : (available[0]?.[0] ?? 1),
  );
  const combined = ranges.length === 1 && ranges[0][1] > ranges[0][0];
  const expanded = Boolean(participant.entry_id && (participant.rounds_played ?? 4) < 4);
  const circlesId = `${esc(participant.id || 'result')}-circles`;
  return /* HTML */ `
    <fieldset
      class="game-selector"
      aria-label="${gameQuestion}"
      data-game-selector
      data-limit="${limit}"
      data-game-first="${first}"
      data-game-count="${rangeCount(visible)}"
      data-substitution-open="${expanded}"
      data-selected="${JSON.stringify(ranges)}"
      data-occupied="${JSON.stringify(occupied)}"
      data-available="${JSON.stringify(available)}"
      data-visible="${JSON.stringify(visible)}"
    >
      <div data-game-choices>
        ${choices(ranges, occupied, available, visible, first, circlesId, expanded)}
      </div>
      <div
        id="${circlesId}"
        class="game-participation"
        data-game-participation
        ${!expanded || !available.length ? 'hidden' : ''}
      >
        <label>
          參與圈數
          <span class="game-participation-select">
            <select
              name="roundsPlayed"
              ${combined ? 'disabled' : ''}
              required
              aria-describedby="${esc(participant.id || 'result')}-circles-warning"
            >
              ${[1, 2, 3, 4]
                .map(
                  (n) =>
                    `<option value="${n}" ${n === (combined ? 4 : (participant.rounds_played ?? 4)) ? 'selected' : ''}>${n} 圈</option>`,
                )
                .join('')}
            </select>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              aria-hidden="true"
            >
              <path d="m5 7 5 5 5-5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </span>
        </label>
        <p
          id="${esc(participant.id || 'result')}-circles-warning"
          class="field-warning"
          data-field-warning="roundsPlayed"
          role="alert"
          hidden
        ></p>
      </div>
    </fieldset>
  `;
}

export function setSubstitutionVisibility(fieldset, expanded) {
  fieldset.dataset.substitutionOpen = String(expanded);
  fieldset.querySelector('[data-game-participation]').hidden = !expanded;
  const checkbox = fieldset.querySelector('[data-game-substitution-checkbox]');
  if (checkbox) {
    checkbox.checked = expanded;
    checkbox.setAttribute('aria-expanded', String(expanded));
  }
}

export function handleGameSelection(event) {
  const choice = event.type === 'change' && event.target.closest('[data-game-choice]');
  const arrow = event.type === 'click' && event.target.closest('[data-game-scroll]');
  const selectAll = event.type === 'change' && event.target.closest('[data-game-all]');
  const substitution =
    ['click', 'change'].includes(event.type) && event.target.closest('[data-game-substitution]');
  if (!choice && !arrow && !selectAll && !substitution) return;
  const fieldset = (choice || arrow || selectAll || substitution).closest('[data-game-selector]');
  if (substitution) {
    const feedback = fieldset.querySelector('[data-game-substitution-feedback]');
    const checkbox = fieldset.querySelector('[data-game-substitution-checkbox]');
    const multiple = rangeCount(JSON.parse(fieldset.dataset.selected)) > 1;
    const expanded = fieldset.dataset.substitutionOpen === 'true';
    if (multiple && !expanded) {
      if (event.type === 'click') event.preventDefault();
      else checkbox.checked = false;
      feedback.textContent = '請先只選一將，再設定合打圈數。';
      feedback.hidden = false;
      return;
    }
    if (event.type === 'change') {
      feedback.hidden = true;
      setSubstitutionVisibility(fieldset, checkbox.checked);
    }
    return;
  }
  if (arrow) {
    scrollGameChoices(fieldset, Number(arrow.dataset.gameScroll));
    return;
  }
  const form = fieldset.closest('form');
  form.dataset.dirty = 'true';
  const available = JSON.parse(fieldset.dataset.available);
  let ranges = JSON.parse(fieldset.dataset.selected);
  if (choice) ranges = toggleGame(ranges, Number(choice.value), choice.checked);
  if (selectAll) ranges = selectAll.checked ? available : [];
  fieldset.dataset.selected = JSON.stringify(ranges);
  const { count, label, allSelected } = selectionFeedback(ranges, available);
  fieldset
    .querySelector('[data-game-substitution-checkbox]')
    ?.setAttribute('aria-disabled', String(count > 1));
  const feedback = fieldset.querySelector('[data-game-substitution-feedback]');
  if (feedback) feedback.hidden = true;
  fieldset.querySelector('[data-game-selection-label]').textContent = count
    ? `已選 ${count} 將`
    : '記錄將數';
  for (const input of fieldset.querySelectorAll('[data-game-choice]'))
    input.checked = ranges.some(([a, b]) => a <= Number(input.value) && Number(input.value) <= b);
  const all = fieldset.querySelector('[data-game-all]');
  if (all) all.checked = allSelected;
  const summary = fieldset.querySelector('.game-choice-summary');
  summary.hidden = !count;
  summary.textContent = count ? `已選 ${label} · 共 ${count} 將` : '';
  fieldset.querySelector('[data-game-continuity]').hidden = ranges.length <= 1;
  const combined = count > 1;
  fieldset.querySelector('[data-game-participation]').hidden =
    !available.length || fieldset.dataset.substitutionOpen !== 'true';
  const circles = form.elements?.roundsPlayed;
  if (circles) {
    if (combined) circles.value = '4';
    circles.disabled = combined;
  }
}

export function gameRangeFromForm(form) {
  const range = selectedGameRange(
    JSON.parse(form.querySelector('[data-game-selector]').dataset.selected),
  );
  const field = form.elements?.roundsPlayed;
  if (!field) return range;
  const roundsPlayed = Number(field.value);
  if (!Number.isSafeInteger(roundsPlayed) || roundsPlayed < 1 || roundsPlayed > 4)
    throw new Error('參與圈數必須為 1 至 4 圈。');
  if (range.startGame !== range.endGame && roundsPlayed !== 4)
    throw new Error('未滿 4 圈的成績請單獨記錄一將；多將合併紀錄須每將參與 4 圈。');
  return { ...range, roundsPlayed };
}
