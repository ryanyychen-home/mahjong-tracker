// The return trip for Poker House's hidden Mahjong portal.
export const POKER_URL = 'https://poker.playfuni.net';
export const DOUBLE_TAP_WINDOW_MS = 350;
export const PORTAL_DURATION_MS = 3600;
export const REDUCED_MOTION_DURATION_MS = 450;

export function createDoubleTapDetector(windowMs = DOUBLE_TAP_WINDOW_MS) {
  let last = null;
  return {
    tap(now) {
      if (last !== null && now - last >= 0 && now - last <= windowMs) {
        last = null;
        return true;
      }
      last = now;
      return false;
    },
    reset() {
      last = null;
    },
  };
}

export function enablePokerPortal(doc = document, win = window) {
  const trigger = doc.querySelector('[data-poker-portal]');
  if (!trigger) return;
  const detector = createDoubleTapDetector();
  let overlay = null,
    timer;
  const warmUp = () => {
    if (doc.querySelector('link[data-poker-preload]')) return;
    const link = doc.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = '/poker-logo.svg';
    link.dataset.pokerPreload = '';
    doc.head.append(link);
  };
  const reset = () => {
    win.clearTimeout(timer);
    if (overlay) {
      overlay.remove();
      overlay = null;
      trigger.focus({ preventScroll: true });
    }
    detector.reset();
  };
  trigger.addEventListener('pointerdown', warmUp);
  trigger.addEventListener('click', () => {
    if (overlay || !detector.tap(win.performance.now())) return;
    warmUp();
    win.navigator.vibrate?.(20);
    const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduced ? REDUCED_MOTION_DURATION_MS : PORTAL_DURATION_MS;
    overlay = doc.createElement('dialog');
    overlay.className = `php${reduced ? ' php-reduced' : ' php-toss'}`;
    overlay.setAttribute('aria-label', '前往 1365 Poker House');
    overlay.setAttribute('closedby', 'none');
    overlay.style.setProperty('--php-dur', `${duration}ms`);
    overlay.innerHTML = `${reduced ? '' : '<div class="php-table-scene">' + tossScene() + '</div>'}
      <div class="php-destination"></div>
      <div class="php-center">
        ${reduced ? '' : '<div class="php-glow"></div>'}
        <img src="/poker-logo.svg" alt="" class="php-icon" width="168" height="168" />
      </div>
      <div class="php-caption"><span class="php-caption-name">1365 Poker House</span></div>`;
    overlay.addEventListener('cancel', (event) => event.preventDefault());
    doc.body.append(overlay);
    overlay.showModal();
    timer = win.setTimeout(() => win.location.assign(POKER_URL), duration);
  });
  // Back/forward cache restores the old DOM, including an open transition.
  win.addEventListener('pageshow', (event) => {
    if (event.persisted) reset();
  });
}

function tossScene() {
  const pieces = {
    left: [
      { kind: 'chip', label: '5', color: 'red' },
      { kind: 'pcard', rank: 'A', suit: '♠', back: 'blue' },
      { kind: 'chip', label: '50', color: 'green' },
      { kind: 'chip', label: '100' },
      { kind: 'pcard', rank: 'K', suit: '♥', color: 'red', back: 'red' },
      { kind: 'chip', label: '50', color: 'green' },
      { kind: 'pcard', rank: 'J', suit: '♦', color: 'red', back: 'red' },
      { kind: 'chip', label: '5', color: 'red' },
      { kind: 'chip', label: '25', color: 'blue' },
      { kind: 'chip', label: '1', color: 'white' },
      { kind: 'chip', label: '100' },
      { kind: 'chip', label: '50', color: 'green' },
      { kind: 'chip', label: '5', color: 'red' },
    ],
    right: [
      { kind: 'pcard', rank: 'Q', suit: '♣', back: 'red' },
      { kind: 'chip', label: '25', color: 'blue' },
      { kind: 'chip', label: '1', color: 'white' },
      { kind: 'pcard', rank: 'A', suit: '♥', color: 'red', back: 'blue' },
      { kind: 'chip', label: '50', color: 'green' },
      { kind: 'pcard', rank: '10', suit: '♠', back: 'blue' },
      { kind: 'chip', label: '1', color: 'white' },
      { kind: 'chip', label: '25', color: 'blue' },
      { kind: 'chip', label: '100' },
      { kind: 'chip', label: '5', color: 'red' },
      { kind: 'chip', label: '50', color: 'green' },
      { kind: 'chip', label: '1', color: 'white' },
      { kind: 'chip', label: '25', color: 'blue' },
    ],
  };
  return (
    '<div class="php-mat"></div>' +
    ['left', 'right']
      .map((side) =>
        pieces[side]
          .map((piece, i) => {
            const { rank, suit } = piece;
            const face =
              piece.kind === 'chip'
                ? '<span class="php-chip-value">' + piece.label + '</span>'
                : '<span class="php-card-body"><span class="php-card-front"><span class="php-card-corner">' +
                  rank +
                  '<small>' +
                  suit +
                  '</small></span><span class="php-card-suit">' +
                  suit +
                  '</span><span class="php-card-corner php-card-bottom">' +
                  rank +
                  '<small>' +
                  suit +
                  '</small></span></span><span class="php-card-back php-back-' +
                  piece.back +
                  '"></span></span>';
            return (
              '<span aria-hidden="true" class="php-fly php-fly-' +
              side +
              ' php-' +
              piece.kind +
              (piece.color ? ' php-' + piece.color : '') +
              ' php-lane-' +
              i +
              '">' +
              face +
              '</span>'
            );
          })
          .join(''),
      )
      .join('')
  );
}
