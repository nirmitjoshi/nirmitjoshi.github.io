// Sharp architectural 32x32 geometric icons (2px stroke grid, 90-degree corners).
// Zero rounded corners, zero emojis, zero external dependencies.

const PATHS = {
  home:
    '<path d="M16 3L2 17l1.41 1.41L6 15.83V29h20V15.83l2.59 2.58L30 17zm-2 24v-8h4v8zm10 0h-4V17h-8v10H8V13.83l8-8 8 8z"/>',
  calendar:
    '<path d="M26 6h-4V2h-2v4h-8V2h-2v4H4v22h24V6zm0 20H6V14h20zm0-14H6V8h4v2h2V8h8v2h2V8h4z"/>',
  'checkbox-checked':
    '<path d="M4 4v24h24V4zm22 22H6V6h20z"/><polygon points="14,21.5 9,16.5 10.41,15.09 14,18.67 21.59,11.09 23,12.5"/>',
  activity:
    '<polygon points="19,27.5 12,10.5 8.5,17 2,17 2,15 7.3,15 12.2,5.8 19.1,22.5 22.6,15 30,15 30,17 23.9,17"/>',
  book:
    '<path d="M6 4v24h20V4zm2 2h3v20H8zm16 20H13V6h11z"/><rect x="15" y="10" width="7" height="2"/><rect x="15" y="15" width="7" height="2"/>',
  settings:
    '<path d="M4 7h6v2H4zm12 0h12v2H16zm-6-2h6v6h-6zm2 2v2h2V7zM4 15h14v2H4zm20 0h4v2h-4zm-6-2h6v6h-6zm2 2v2h2v-2zM4 23h8v2H4zm14 0h10v2H18zm-6-2h6v6h-6zm2 2v2h2v-2z"/>',
  logout:
    '<path d="M4 4h12v2H6v20h10v2H4z"/><polygon points="21.41,9.59 20,11 24,15 12,15 12,17 24,17 20,21 21.41,22.41 27.83,16"/>',
  notification:
    '<path d="M26 22v-2l-2-2V12l-4-4h-3V4h-2v4h-3l-4 4v6l-2 2v2h7v4h6v-4zm-9 2h-2v-2h2zm-7-4v-7.17L12.83 10h6.34L22 12.83V20z"/>',
  'arrow-up-right':
    '<polygon points="9,5 9,8 21.88,8 5.44,24.44 7.56,26.56 24,10.12 24,23 27,23 27,5"/>',
  'arrow-right':
    '<polygon points="18,5 15.88,7.12 23.26,14.5 4,14.5 4,17.5 23.26,17.5 15.88,24.88 18,27 29,16"/>',
  'chevron-left':
    '<polygon points="10,16 20,6 21.4,7.4 12.8,16 21.4,24.6 20,26"/>',
  'chevron-right':
    '<polygon points="22,16 12,26 10.6,24.6 19.2,16 10.6,7.4 12,6"/>',
  'chevron-down':
    '<polygon points="16,22 6,12 7.4,10.6 16,19.2 24.6,10.6 26,12"/>',
  close:
    '<polygon points="24,9.4 22.6,8 16,14.6 9.4,8 8,9.4 14.6,16 8,22.6 9.4,24 16,17.4 22.6,24 24,22.6 17.4,16"/>',
  add:
    '<polygon points="17,15 17,8 15,8 15,15 8,15 8,17 15,17 15,24 17,24 17,17 24,17 24,15"/>',
  edit:
    '<rect x="4" y="26" width="24" height="2"/><path d="M25.41 9L21 4.59 6 19.59V24h4.41zM9.59 22H8v-1.59l10-10L19.59 12zM21 10.59L19.41 9 21 7.41 22.59 9z"/>',
  'trash-can':
    '<rect x="12" y="12" width="2" height="12"/><rect x="18" y="12" width="2" height="12"/><path d="M4 6v2h2v20h20V8h2V6zm4 20V8h16v18z"/><rect x="12" y="2" width="8" height="2"/>',
  renew:
    '<polygon points="21.41,3.59 20,5 23,8 6,8 6,16 8,16 8,10 23,10 20,13 21.41,14.41 26.83,9"/><polygon points="10.59,28.41 12,27 9,24 26,24 26,16 24,16 24,22 9,22 12,19 10.59,17.59 5.17,23"/>',
  copy:
    '<path d="M28 10v18H10V10zm-2 2H12v14h14z"/><path d="M4 20V4h16v2H6v14z"/>',
  checkmark:
    '<polygon points="13,24 4,15 5.41,13.59 13,21.17 26.59,7.59 28,9"/>',
  music:
    '<path d="M12 6v14H6v6h8V12h10v6h-6v6h8V6zm0 18H8v-2h4zm12-2h-4v-2h4zm0-12H14V8h10z"/>',
};

export const ICON_NAMES = Object.freeze(Object.keys(PATHS));

// Enable CSS :active press states on iOS Safari touch devices (passive no-op listener).
if (typeof document !== 'undefined' && typeof window !== 'undefined' && !window.__nirmitTouchActive) {
  window.__nirmitTouchActive = true;
  document.addEventListener('touchstart', () => {}, { passive: true });
}

export function icon(name, size = 16, cls = '') {
  const d = PATHS[name] || '';
  return `<svg class="ico${cls ? ' ' + cls : ''}" width="${size}" height="${size}" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">${d}</svg>`;
}
