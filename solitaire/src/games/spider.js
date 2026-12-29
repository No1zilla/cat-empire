// Spider with one, two or four suits. Card = 0..103, rank = c % 13, each run of 13 is one suit.
// Deals are not solver-checked.
import { mulberry32, shuffle } from '../rng.js';
import { columns, fit } from './layout.js';
import { spiderJoker } from './boosters.js';

const rank = (c) => c % 13;
const PILES = 10;

// Suit indexes match art.js: 0 hearts, 1 diamonds, 2 clubs, 3 spades.
const SUITS = { 1: [3], 2: [3, 0], 4: [3, 0, 2, 1] };
const TITLES = { 1: '1 масть', 2: '2 масти', 4: '4 масти' };

function rules(suits) {
const suitOf = (c) => SUITS[suits][Math.floor(c / 13) % suits];

/** True when the last n cards of a column step down by one in one suit. */
const isRun = (up, n) => {
  if (n < 1 || n > up.length) return false;
  for (let i = up.length - n; i < up.length - 1; i++) {
    if (rank(up[i]) !== rank(up[i + 1]) + 1 || suitOf(up[i]) !== suitOf(up[i + 1])) return false;
  }
  return true;
};

function deal(seed) {
  const deck = shuffle(Array.from({ length: 104 }, (_, i) => i), mulberry32(seed));
  const t = [];
  for (let i = 0; i < PILES; i++) t.push({ down: deck.splice(0, i < 4 ? 5 : 4), up: deck.splice(0, 1) });
  return { stock: deck, done: [], t };
}

const flip = (col) =>
  col.up.length || !col.down.length ? col : { down: col.down.slice(0, -1), up: [col.down.at(-1)] };

/** Moves a finished king-to-ace run off the column. */
function collect(next, i) {
  const col = next.t[i];
  if (!isRun(col.up, 13) || rank(col.up.at(-13)) !== 12) return;
  next.done = [...next.done, col.up.slice(-13)];
  next.t[i] = flip({ down: col.down, up: col.up.slice(0, -13) });
}

function apply(s, m) {
  if (m.from === 'd') {
    if (!s.stock.length || s.t.some((c) => !c.up.length)) return null;
    const next = { stock: s.stock.slice(0, -PILES), done: s.done, t: s.t.slice() };
    const row = s.stock.slice(-PILES);
    for (let i = 0; i < PILES; i++) next.t[i] = { down: s.t[i].down, up: [...s.t[i].up, row[i]] };
    for (let i = 0; i < PILES; i++) collect(next, i);
    return next;
  }
  const a = Number(m.from?.slice(1));
  const b = Number(m.to?.slice(1));
  const n = m.n || 1;
  const src = s.t[a];
  const dst = s.t[b];
  if (!src || !dst || a === b || m.from[0] !== 't' || m.to[0] !== 't' || !isRun(src.up, n)) return null;
  const cards = src.up.slice(-n);
  if (dst.up.length && rank(dst.up.at(-1)) !== rank(cards[0]) + 1) return null;
  const next = { stock: s.stock, done: s.done, t: s.t.slice() };
  next.t[a] = flip({ down: src.down, up: src.up.slice(0, -n) });
  next.t[b] = { down: dst.down, up: [...dst.up, ...cards] };
  collect(next, b);
  return next;
}

const runLength = (up) => {
  let n = up.length ? 1 : 0;
  while (isRun(up, n + 1)) n++;
  return n;
};

function best(s, from, n) {
  if (from === 'd') return apply(s, { from }) ? { from } : null;
  const src = s.t[Number(from.slice(1))];
  const pointless = n === src.up.length && !src.down.length;
  let target = null;
  let value = -1;
  for (let i = 0; i < PILES; i++) {
    const m = { from, to: `t${i}`, n };
    if (!apply(s, m)) continue;
    const top = s.t[i].up.at(-1);
    // A matching suit keeps the run movable, so it beats any other landing place.
    const same = top !== undefined && suitOf(top) === suitOf(src.up.at(-n));
    const v = top !== undefined ? 1 + runLength(s.t[i].up) + (same ? 100 : 0) : pointless ? -1 : 0;
    if (v > value) [target, value] = [m, v];
  }
  return target;
}

function hint(s) {
  let found = null;
  let value = 0;
  for (let a = 0; a < PILES; a++) {
    const src = s.t[a];
    const n = runLength(src.up);
    if (!n) continue;
    for (let b = 0; b < PILES; b++) {
      const m = { from: `t${a}`, to: `t${b}`, n };
      if (!apply(s, m)) continue;
      const dst = s.t[b];
      const under = src.up[src.up.length - n - 1];
      // Worth suggesting only if it joins a longer run or uncovers something.
      const moved = suitOf(src.up.at(-n));
      const betterSuit = dst.up.length && suitOf(dst.up.at(-1)) === moved && under !== undefined && suitOf(under) !== moved;
      if (under !== undefined && rank(under) === rank(src.up.at(-n)) + 1 && !betterSuit) continue;
      let v = 0;
      if (dst.up.length) v = 10 + runLength(dst.up) + (src.down.length && n === src.up.length ? 20 : 0);
      else if (src.down.length || under !== undefined) v = 5;
      if (v > value) [found, value] = [m, v];
    }
  }
  return found ?? (apply(s, { from: 'd' }) ? { from: 'd' } : null);
}

return {
  id: suits === 1 ? 's' : `s${suits}`,
  family: 's',
  title: suits === 1 ? 'Паук' : `Паук ${TITLES[suits]}`,
  variant: TITLES[suits],
  max: 8,
  roundMs: 8 * 60 * 1000,
  cards: 104,
  face: (c) => ({ rank: rank(c), suit: suitOf(c) }),
  // Without a solver the bot plays at a steady pace; more suits, slower bot.
  botSlowness: suits,
  deal,
  apply,
  joker(s) {
    const next = spiderJoker(s, (c) => ({ rank: rank(c), suit: suitOf(c) }));
    if (next) for (let i = 0; i < PILES; i++) collect(next, i);
    return next;
  },
  score: (s) => s.done.length,
  picked(s, from, n = 1) {
    const col = s.t[Number(from.slice(1))];
    return col && isRun(col.up, n) ? col.up.slice(-n) : [];
  },
  seed: (from) => from >>> 0,
  solve: null,
  // Stuck only when there is nothing legal at all. The hint skips moves it merely dislikes.
  stuck(s) {
    if (apply(s, { from: 'd' })) return false;
    return !s.t.some((src, a) =>
      src.up.some((_, k) =>
        s.t.some(
          (dst, b) =>
            // Carrying a whole column into an empty one changes nothing.
            !(!dst.up.length && !src.down.length && k + 1 === src.up.length) && apply(s, { from: `t${a}`, to: `t${b}`, n: k + 1 }) !== null
        )
      )
    );
  },
  best,
  hint,
  events(prev, next) {
    const out = [];
    const diff = next.done.length - prev.done.length;
    for (let i = 0; i < Math.abs(diff); i++) {
      out.push({ suit: (Math.min(prev.done.length, next.done.length) + i) % 4, d: Math.sign(diff) });
    }
    return out;
  },

  layout(s, width, height) {
    const { cw, ch, gap, x } = columns(width, PILES, height, 7.5);
    const cards = [];
    const slots = [];
    const zones = [];
    const top = gap;

    for (let i = 0; i < 8; i++) slots.push({ x: x(0) + i * cw * 0.5, y: top, kind: 'empty' });
    s.done.forEach((run, i) =>
      run.forEach((id, k) => cards.push({ id, x: x(0) + i * cw * 0.5, y: top, z: i * 13 + k + 1, up: true, from: null }))
    );
    s.stock.forEach((id, k) => {
      const pack = Math.floor(k / PILES);
      cards.push({ id, x: x(9) - pack * cw * 0.3, y: top, z: k + 1, up: false, from: 'd', n: 1 });
    });

    const y0 = top + ch + gap * 4;
    s.t.forEach((col, i) => {
      slots.push({ x: x(i), y: y0, kind: 'empty' });
      zones.push({ to: `t${i}`, x: x(i), y: y0, w: cw, h: height - y0 });
      const { down, up } = fit(col.down.length, col.up.length, ch, height - y0);
      let y = y0;
      col.down.forEach((id, k) => {
        cards.push({ id, x: x(i), y, z: k + 1, up: false, from: null });
        y += down;
      });
      col.up.forEach((id, k) => {
        const n = col.up.length - k;
        cards.push({ id, x: x(i), y, z: col.down.length + k + 1, up: true, from: isRun(col.up, n) ? `t${i}` : null, n });
        y += up;
      });
    });

    return { cw, ch, cards, slots, zones };
  }
};
}

export const spider = rules(1);
export const spider2 = rules(2);
export const spider4 = rules(4);
