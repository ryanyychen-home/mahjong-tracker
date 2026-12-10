// The return trip for Poker House's hidden Mahjong portal.
export const POKER_URL = 'https://poker.playfuni.net';
export const DOUBLE_TAP_WINDOW_MS = 350;
export const PORTAL_DURATION_MS = 2800;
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
    overlay.className = `php${reduced ? ' php-reduced' : ''}`;
    overlay.setAttribute('aria-label', '前往 1365 Poker House');
    overlay.setAttribute('closedby', 'none');
    overlay.style.setProperty('--php-dur', `${duration}ms`);
    overlay.innerHTML = `${reduced ? '' : fusionScene()}
      <div class="php-destination"></div>
      <div class="php-center">
        ${reduced ? '' : '<img src="/logo.png" alt="" class="php-source" width="168" height="168" /><div class="php-flash"></div>'}
        <img src="/poker-logo.svg" alt="" class="php-icon" width="168" height="168" />
      </div>
      <div class="php-caption"><span class="php-caption-small">前往</span><span class="php-caption-name">1365 Poker House</span></div>`;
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

function fusionScene() {
  const pieces = [
    { kind: 'chip', label: '100' },
    { kind: 'pcard', rank: 'A', suit: '♠' },
    { kind: 'chip', label: '5', red: true },
    { kind: 'pcard', rank: 'K', suit: '♥', red: true },
    { kind: 'chip', label: '100' },
    { kind: 'pcard', rank: 'Q', suit: '♦', red: true },
  ];
  return (
    '<div class="php-fusion-bg"></div>' +
    ['left', 'right']
      .map((side, sideIndex) =>
        pieces
          .map((piece, i) => {
            const rank = sideIndex && piece.rank === 'A' ? 'J' : piece.rank;
            const suit = sideIndex && piece.suit === '♠' ? '♣' : piece.suit;
            const face =
              piece.kind === 'chip'
                ? '<span class="php-chip-value">' + piece.label + '</span>'
                : '<span class="php-card-corner">' +
                  rank +
                  '<small>' +
                  suit +
                  '</small></span><span class="php-card-suit">' +
                  suit +
                  '</span><span class="php-card-corner php-card-bottom">' +
                  rank +
                  '<small>' +
                  suit +
                  '</small></span>';
            return (
              '<span aria-hidden="true" class="php-fly php-fly-' +
              side +
              ' php-' +
              piece.kind +
              (piece.red ? ' php-red' : '') +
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
