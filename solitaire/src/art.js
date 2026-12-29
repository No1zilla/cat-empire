// Suits, card faces, backs and icons are drawn here as SVG; only the J, Q and K figures are images.

const SUIT_PATHS = [
  '<path d="M50 90C20 68 4 50 4 30 4 16 15 7 28 7c10 0 18 6 22 15 4-9 12-15 22-15 13 0 24 9 24 23 0 20-16 38-46 60z"/>',
  '<path d="M50 3C62 22 74 37 89 50 74 63 62 78 50 97 38 78 26 63 11 50 26 37 38 22 50 3z"/>',
  '<circle cx="50" cy="27" r="22"/><circle cx="27" cy="59" r="22"/><circle cx="73" cy="59" r="22"/><path d="M45 45h10v14c0 18 4 29 15 37H30c11-8 15-19 15-37z"/>',
  '<path d="M50 4c12 20 45 37 45 61 0 15-11 23-23 23-9 0-16-5-19-12 0 9 4 16 15 21H32c11-5 15-12 15-21-3 7-10 12-19 12C16 88 5 80 5 65 5 41 38 24 50 4z"/>'
];
const RED = [true, true, false, false];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
export const SUIT_NAMES = ['червей', 'бубен', 'треф', 'пик'];

/** Gradients and suit symbols shared by every card; injected into the page once. */
export const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffefa"/><stop offset="1" stop-color="#efe4cc"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".5" stop-color="#eab944"/><stop offset="1" stop-color="#a8731b"/></linearGradient>
  <linearGradient id="red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8354a"/><stop offset="1" stop-color="#a10b27"/></linearGradient>
  <linearGradient id="ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4a6b"/><stop offset="1" stop-color="#101728"/></linearGradient>
  <radialGradient id="backfill" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="var(--back-1)"/><stop offset="1" stop-color="var(--back-2)"/></radialGradient>
  <pattern id="lattice" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M6 0L12 6 6 12 0 6z" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width=".9"/><circle cx="6" cy="6" r="1.1" fill="#fff" fill-opacity=".35"/></pattern>
  ${SUIT_PATHS.map((p, i) => `<symbol id="suit${i}" viewBox="0 0 100 100">${p}</symbol>`).join('')}
</defs></svg>`;

export const suit = (i, attrs = '') => `<use href="#suit${i}" ${attrs}/>`;

const SUIT_CODES = ['H', 'D', 'C', 'S'];

/** File name of a court figure in public/courts (classic French deck, public domain). */
export const courtName = (rank, s) => `${RANKS[rank]}${SUIT_CODES[s]}`;
export const courtUrl = (name) => `courts/${name}.webp`;

/** Card front, 100 x 145: oversized index on top (stays readable in a fan), one large suit below. */
export function cardFace(rank, s, href = courtUrl) {
  const color = RED[s] ? '#d51f2c' : '#161616';
  const index = `<text x="${rank === 9 ? 3 : 7}" y="36" font-size="41" font-weight="800" font-family="system-ui, Arial, sans-serif"
      letter-spacing="${rank === 9 ? -4 : 0}" fill="${color}">${RANKS[rank]}</text>${suit(s, `x="60" y="6" width="33" height="33" fill="${color}"`)}`;

  const art =
    rank >= 10
      ? `<image href="${href(courtName(rank, s))}" x="8" y="45" width="84" height="96"/>
         <rect x="8" y="45" width="84" height="96" rx="2" fill="none" stroke="#161616" stroke-width="1.2"/>`
      : suit(s, `x="13" y="55" width="74" height="80" fill="${color}"`);

  return `<svg viewBox="0 0 100 145" preserveAspectRatio="none"><rect x=".7" y=".7" width="98.600" height="143.600" rx="8" fill="#fff" stroke="#9a9a9a" stroke-width="1.400"/>${index}${art}</svg>`;
}

export const cardBack = () => `<svg viewBox="0 0 100 145" preserveAspectRatio="none">
  <rect x=".7" y=".7" width="98.600" height="143.600" rx="8" fill="#fff" stroke="#9a9a9a" stroke-width="1.400"/>
  <rect x="6" y="6" width="88" height="133" rx="4" fill="url(#backfill)"/>
  <rect x="6" y="6" width="88" height="133" rx="4" fill="url(#lattice)"/>
  <rect x="12" y="12" width="76" height="121" rx="3" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2"/></svg>`;

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14" fill="none" stroke-width="2.8"/>',
  undo: '<path d="M9 6L4 11l5 5M4 11h10a6 6 0 010 12h-3" fill="none" stroke-width="2.4"/>',
  hint: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-4 10.500c1 1 1 2 1 2.500h6c0-.5 0-1.500 1-2.500A6 6 0 0012 3z" fill="none" stroke-width="2"/>',
  freeze: '<path d="M12 2v20M3.500 7l17 10M3.500 17l17-10M9 3.500L12 6l3-2.500M9 20.500l3-2.500 3 2.500" fill="none" stroke-width="2"/>',
  joker: '<path d="M5 18c0-6-2-8-3-9 4-1 7 1 8 5 0-5 1-8 2-10 1 2 2 5 2 10 1-4 4-6 8-5-1 1-3 3-3 9zM5 21h14" fill="none" stroke-width="1.8"/>',
  shuffle: '<path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c5 0 7-10 12-10h3M18 4l3 3-3 3M18 14l3 3-3 3" fill="none" stroke-width="2"/>',
  energy: '<path d="M13 2L5 14h5l-1 8 9-13h-5z" fill="none" stroke-width="2"/>',
  shield: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z" fill="none" stroke-width="2"/>',
  flag: '<path d="M5 22V3m0 1h13l-3 4.500 3 4.500H5" fill="none" stroke-width="2.2"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M18.500 6.500a8 8 0 010 11" fill="none" stroke-width="2"/>',
  mute: '<path d="M4 9v6h4l5 4V5L8 9zM16 9.500l5 5M21 9.500l-5 5" fill="none" stroke-width="2"/>',
  cup: '<path d="M7 4h10v5a5 5 0 01-10 0zM7 6H4c0 3 1.500 4.500 3.500 4.500M17 6h3c0 3-1.500 4.500-3.500 4.500M12 14v4m-4 3h8l-1-3H9z" fill="none" stroke-width="2"/>',
  shop: '<path d="M5 8h14l-1 13H6zM9 10V6a3 3 0 016 0v4" fill="none" stroke-width="2"/>',
  swords: '<path d="M4 4l10 10M20 4L10 14M6 14l4 4M18 14l-4 4M5 19l3-3M19 19l-3-3" fill="none" stroke-width="2.2"/>',
  gift: '<path d="M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7C9 7 7 6 7 4.500S10 2 12 7c2-5 5-4 5-2.500S15 7 12 7z" fill="none" stroke-width="2"/>',
  friends: '<path d="M8.500 11a3.500 3.500 0 100-7 3.500 3.500 0 000 7zM2 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 11a3 3 0 100-6M17.500 14c3 .5 4.500 2.500 4.500 6" fill="none" stroke-width="2"/>',
  back: '<path d="M15 5l-7 7 7 7" fill="none" stroke-width="2.6"/>'
};

export const icon = (name) =>
  `<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

export const coin = () =>
  '<svg class="coin" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="url(#gold)" stroke="#8a5a10"/><circle cx="12" cy="12" r="7" fill="none" stroke="#8a5a10" stroke-opacity=".6"/><use href="#suit3" x="7" y="7" width="10" height="10" fill="#8a5a10"/></svg>';

export const logo = () => `<svg class="logo" viewBox="0 0 400 110" role="img" aria-label="Косынка">
  <g font-family="Georgia, 'Noto Serif', serif" font-weight="800" font-size="70" text-anchor="middle" letter-spacing="2">
    <text x="200" y="84" fill="#3a1d05" stroke="#3a1d05" stroke-width="12" stroke-linejoin="round" textLength="360" lengthAdjust="spacingAndGlyphs">КОСЫНКА</text>
    <text x="200" y="79" fill="url(#gold)" stroke="#fff3c4" stroke-width="1.200" textLength="360" lengthAdjust="spacingAndGlyphs">КОСЫНКА</text>
  </g>
  <path d="M60 100h110m60 0h110" stroke="url(#gold)" stroke-width="2"/>${suit(3, 'x="190" y="90" width="20" height="20" fill="url(#gold)"')}
</svg>`;
