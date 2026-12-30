// The expedition map, the tournament chest, the cup and the rivals' faces.
// The paintings (FLUX.1 schnell, Apache-2.0) come from art/draw.py; the road and its stops are vector.
const W = 400;
const H = 267; // the paintings are 3:2
const CHAPTERS = 6;

const stop = (offset, color) => `<stop offset="${offset}" stop-color="${color}"/>`;
const gradient = (id, colors) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${colors.map((c, i) => stop(i / (colors.length - 1), c)).join('')}</linearGradient>`;
const circle = (x, y, r, fill, extra = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;

/** Where the five steps of a chapter sit on the road. The sides get cropped on narrow frames, so stay central. */
const NODES = [[92, 243], [146, 227], [200, 245], [254, 228], [308, 243]];

/**
 * @param {{chapter:number, step:number, locked?:boolean, mark?:string}} options
 * step: how many of the chapter's five steps are done.
 */
export function expeditionScene({ chapter, step, locked = false, mark = '★' }) {
  const road = `M-10 255 C30 261 60 247 ${NODES[0]} S128 225 ${NODES[1]} S182 247 ${NODES[2]} S236 227 ${NODES[3]} S292 245 ${NODES[4]} S380 237 410 219`;
  const nodes = NODES.map(([x, y], n) => {
    if (n < step) return circle(x, y, 11, '#ffd45c', 'stroke="#8a5a10" stroke-width="2.5"') + path(`M${x - 5} ${y} l3.5 4 l6.5 -8`, 'none', 'stroke="#5a3704" stroke-width="3" stroke-linecap="round"');
    if (n === step) {
      return `<g class="here">${circle(x, y, 15, '#3fd17f', 'stroke="#fff" stroke-width="3"')}<text x="${x}" y="${y + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="#fff">${mark}</text></g>`;
    }
    return circle(x, y, 10, '#fff', 'opacity=".85" stroke="#6b5640" stroke-width="2.5"');
  }).join('');

  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <image href="places/${chapter % CHAPTERS}.jpg" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>
    ${path(road, 'none', 'stroke="#00000045" stroke-width="13" stroke-linecap="round"')}
    ${path(road, 'none', 'stroke="#f3d9a4" stroke-width="8" stroke-linecap="round"')}
    ${path(road, 'none', 'stroke="#b98a4e" stroke-width="1.6" stroke-dasharray="5 7" stroke-linecap="round"')}
    ${locked ? rect(0, 0, W, H, '#060a1c', 'opacity=".55"') + `<g transform="translate(200 158) scale(.7)">${path('M-13 -4 v-9 a13 13 0 0 1 26 0 v9', 'none', 'stroke="#cfd8ee" stroke-width="7"')}${rect(-22, -5, 44, 34, '#e6ecfa', 'rx="7"')}${circle(0, 9, 5, '#4a5478')}${rect(-2, 11, 4, 9, '#4a5478')}</g>` : nodes}
  </svg>`;
}

export const chestArt = () => `<svg viewBox="0 0 100 80" aria-hidden="true">
  <defs>${gradient('wood', ['#c67a3c', '#7a3f1c'])}${gradient('gilt', ['#fff0b0', '#d8941f'])}</defs>
  <ellipse cx="50" cy="74" rx="44" ry="5" fill="#000" opacity=".3"/>
  ${path('M10 34 Q12 8 50 8 T90 34Z', 'url(#wood)', 'stroke="#4a2410" stroke-width="2"')}
  ${rect(10, 34, 80, 38, 'url(#wood)', 'rx="4" stroke="#4a2410" stroke-width="2"')}
  ${rect(8, 31, 84, 8, 'url(#gilt)', 'rx="3"')}
  ${[22, 71].map((x) => rect(x, 10, 7, 62, 'url(#gilt)')).join('')}
  ${rect(42, 30, 16, 20, 'url(#gilt)', 'rx="4" stroke="#8a5a10" stroke-width="1.5"')}${circle(50, 38, 3.4, '#5a3704')}${rect(48.6, 40, 2.8, 6, '#5a3704')}
</svg>`;

export const cupArt = () => `<svg viewBox="0 0 64 64" aria-hidden="true">
  <defs>${gradient('cup', ['#fff6c2', '#ffc93c', '#c8820f'])}</defs>
  ${path('M17 14 H6 q0 19 17 20 M47 14 h11 q0 19 -17 20', 'none', 'stroke="url(#cup)" stroke-width="5" stroke-linecap="round"')}
  ${path('M15 7 h34 v14 q0 19 -17 21 q-17 -2 -17 -21Z', 'url(#cup)', 'stroke="#8a5a10" stroke-width="2"')}
  ${rect(27, 41, 10, 10, 'url(#cup)')}${rect(18, 50, 28, 9, 'url(#cup)', 'rx="3" stroke="#8a5a10" stroke-width="2"')}
  ${path('M32 14 c5 6 11 9 11 14 a6 6 0 0 1 -9 4 l2 6 h-8 l2 -6 a6 6 0 0 1 -9 -4 c0 -5 6 -8 11 -14Z', '#9a5e08')}
</svg>`;

// ---------- the three rivals ----------
// Painted portraits in public/rivals (FLUX.1 schnell, Apache-2.0); the earlier vector ones are kept in art/rivals.
export const portrait = (id) => `<img src="rivals/${id}.jpg" alt="" draggable="false">`;
