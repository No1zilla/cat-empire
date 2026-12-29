// Builds the catalog icon and cover from the game's own artwork: node scripts/store-art.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cardFace, DEFS } from '../src/art.js';

const defs = DEFS.replace(/^<svg[^>]*>|<\/svg>$/g, '')
  .replaceAll('var(--back-1)', '#b51f3c')
  .replaceAll('var(--back-2)', '#4d0717');

// The picture must travel inside the SVG so it can be rasterized on its own.
const court = (name) =>
  `data:image/webp;base64,${readFileSync(new URL(`../public/courts/${name}.webp`, import.meta.url)).toString('base64')}`;

const card = (rank, suit, x, y, w, angle) =>
  `<g transform="translate(${x} ${y}) rotate(${angle})" filter="url(#drop)">${cardFace(rank, suit, court).replace(
    '<svg ',
    `<svg x="${-w / 2}" y="${-w * 0.71}" width="${w}" height="${w * 1.42}" `
  )}</g>`;

const word = (text, x, y, size, length) => `
  <g font-family="Georgia, serif" font-weight="800" font-size="${size}" text-anchor="middle">
    <text x="${x}" y="${y + size * 0.07}" fill="#3a1d05" stroke="#3a1d05" stroke-width="${size * 0.17}" stroke-linejoin="round" textLength="${length}" lengthAdjust="spacingAndGlyphs">${text}</text>
    <text x="${x}" y="${y}" fill="#fff6d8" textLength="${length}" lengthAdjust="spacingAndGlyphs">${text}</text>
  </g>`;

const badge = (x, y, r) => `
  <g transform="translate(${x} ${y}) rotate(10)"><circle r="${r}" fill="#d11b36" stroke="#fff6d8" stroke-width="${r * 0.1}"/>
  <text y="${r * 0.22}" font-family="Georgia, serif" font-weight="800" font-size="${r * 0.62}" text-anchor="middle" fill="#fff">3 в 1</text></g>`;

function sheet(width, height, body) {
  const rays = Array.from({ length: 18 }, (_, i) => `<path d="M0 0L-70 -1200H70z" transform="rotate(${i * 20})"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>${defs}
  <radialGradient id="sun" cx=".5" cy=".4" r=".8"><stop offset="0" stop-color="#ffe45c"/><stop offset=".6" stop-color="#ffae1f"/><stop offset="1" stop-color="#ef6a00"/></radialGradient>
  <filter id="drop" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#5a2500" flood-opacity=".5"/></filter>
</defs>
<rect width="${width}" height="${height}" fill="url(#sun)"/>
<g transform="translate(${width / 2} ${height * 0.42})" fill="#fff" opacity=".16">${rays}</g>
${body}</svg>`;
}

const out = new URL('../art/', import.meta.url);
mkdirSync(out, { recursive: true });

writeFileSync(
  new URL('icon.svg', out),
  sheet(576, 576, `${card(11, 0, 190, 235, 220, -16)}${card(12, 3, 355, 240, 250, 9)}${word('КОСЫНКА', 288, 505, 92, 500)}${badge(494, 378, 66)}`)
);
writeFileSync(
  new URL('cover.svg', out),
  sheet(
    1120,
    630,
    `${card(10, 2, 160, 350, 210, -24)}${card(11, 0, 300, 320, 220, -9)}${card(0, 3, 820, 320, 220, 9)}${card(12, 1, 960, 350, 210, 24)}
     ${card(12, 3, 560, 235, 240, 0)}${word('КОСЫНКА', 560, 520, 150, 820)}
     <text x="560" y="595" font-family="Georgia, serif" font-weight="800" font-size="44" text-anchor="middle" fill="#3a1d05">Дуэли с друзьями · Паук · Три пика</text>
     ${badge(1010, 100, 78)}`
  )
);
