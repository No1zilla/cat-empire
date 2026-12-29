// TriPeaks: clear 28 cards by stepping one rank up or down from the waste card (K and A touch).
import { mulberry32, shuffle } from '../rng.js';
import { columns } from './layout.js';
import { peaksJoker } from './boosters.js';

const rank = (c) => c % 13;
const suit = (c) => Math.floor(c / 13);
const adjacent = (a, b) => [1, 12].includes(Math.abs(rank(a) - rank(b)));

// Rows: 0..2 tips, 3..8, 9..17, 18..27 base. COVERS[i] = cards lying on top of card i.
export const COVERS = [];
for (let p = 0; p < 3; p++) COVERS[p] = [3 + 2 * p, 4 + 2 * p];
for (let j = 0; j < 6; j++) {
  const m = 9 + 3 * Math.floor(j / 2) + (j % 2);
  COVERS[3 + j] = [m, m + 1];
}
for (let m = 0; m < 9; m++) COVERS[9 + m] = [18 + m, 19 + m];
for (let i = 18; i < 28; i++) COVERS[i] = [];

const isFree = (peaks, i) => peaks[i] !== null && COVERS[i].every((c) => peaks[c] === null);

function deal(seed) {
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => i), mulberry32(seed));
  const peaks = deck.splice(0, 28);
  return { peaks, waste: deck.splice(0, 1), stock: deck };
}

function apply(s, m) {
  if (m.from === 'd') {
    if (!s.stock.length) return null;
    return { peaks: s.peaks, stock: s.stock.slice(0, -1), waste: [...s.waste, s.stock.at(-1)] };
  }
  const i = Number(m.from?.slice(1));
  if (m.from?.[0] !== 'p' || !(i >= 0 && i < 28) || !isFree(s.peaks, i) || !adjacent(s.peaks[i], s.waste.at(-1))) {
    return null;
  }
  const peaks = s.peaks.slice();
  peaks[i] = null;
  return { peaks, stock: s.stock, waste: [...s.waste, s.peaks[i]] };
}

function solve(start, limit = 40000) {
  const seen = new Set();
  const path = [];
  let nodes = 0;
  const walk = (s) => {
    if (s.peaks.every((c) => c === null)) return true;
    if (++nodes > limit) return false;
    let mask = 0;
    s.peaks.forEach((c, i) => c === null && (mask |= 1 << i));
    const k = `${mask}:${s.stock.length}:${rank(s.waste.at(-1))}`;
    if (seen.has(k)) return false;
    seen.add(k);
    for (let i = 27; i >= -1; i--) {
      const m = { from: i < 0 ? 'd' : `p${i}` };
      const next = apply(s, m);
      if (!next) continue;
      path.push(m);
      if (walk(next)) return true;
      path.pop();
    }
    return false;
  };
  return walk(start) ? path : null;
}

export const peaks = {
  id: 'p',
  family: 'p',
  title: 'Три пика',
  max: 28,
  roundMs: 3 * 60 * 1000,
  cards: 52,
  face: (c) => ({ rank: rank(c), suit: suit(c) }),
  deal,
  apply,
  joker: (s) => peaksJoker(s, isFree),
  score: (s) => s.peaks.filter((c) => c === null).length,
  picked: () => [],
  seed(from) {
    for (let seed = from >>> 0; ; seed = (seed + 1) >>> 0) if (solve(deal(seed))) return seed;
  },
  solve,
  stuck: (s) => !s.stock.length && s.peaks.some((c) => c !== null) && !s.peaks.some((_, i) => apply(s, { from: `p${i}` })),
  best(s, from) {
    return apply(s, { from }) ? { from } : null;
  },
  hint(s) {
    const win = solve(s, 8000)?.[0];
    if (win) return win;
    for (let i = 0; i < 28; i++) if (apply(s, { from: `p${i}` })) return { from: `p${i}` };
    return s.stock.length ? { from: 'd' } : null;
  },
  events(prev, next) {
    const d = this.score(next) - this.score(prev);
    if (!d) return [];
    const card = d > 0 ? next.waste.at(-1) : prev.waste.at(-1);
    return [{ suit: suit(card), d: Math.sign(d) }];
  },

  layout(s, width, height) {
    const { cw, ch, gap, x } = columns(width, 10, height, 9);
    const step = cw + gap;
    const cards = [];
    const top = Math.max(gap * 2, height * 0.16);
    const rowH = ch * 0.74;
    const place = (i) => {
      if (i < 3) return [3 * i + 1.5, 0];
      if (i < 9) return [3 * Math.floor((i - 3) / 2) + ((i - 3) % 2) + 1, 1];
      if (i < 18) return [i - 9 + 0.5, 2];
      return [i - 18, 3];
    };
    s.peaks.forEach((id, i) => {
      if (id === null) return;
      const [col, row] = place(i);
      const free = isFree(s.peaks, i);
      cards.push({ id, x: x(0) + col * step, y: top + row * rowH, z: row * 10 + 1, up: free, from: free ? `p${i}` : null, n: 1 });
    });

    const low = top + 3 * rowH + ch * 1.9;
    s.waste.forEach((id, k) => cards.push({ id, x: width / 2 + cw * 0.15, y: low, z: 40 + k, up: true, from: null }));
    s.stock.forEach((id, k) =>
      cards.push({ id, x: width / 2 - cw * 1.15 - Math.min(k, 8) * cw * 0.12, y: low, z: k + 1, up: false, from: 'd', n: 1, count: k === s.stock.length - 1 ? s.stock.length : 0 })
    );

    return { cw, ch, cards, slots: [{ x: width / 2 - cw * 1.15, y: low, kind: 'empty' }], zones: [] };
  }
};
