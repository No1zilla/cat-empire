// Joker and shuffle. Pure and deterministic, so the server replays them like any other move.
import { mulberry32, shuffle } from '../rng.js';

const flip = (col) => (col.up.length || !col.down.length ? col : { down: col.down.slice(0, -1), up: [col.down.at(-1)] });

/** Klondike: the lowest card still missing from the foundations goes home, wherever it lies. */
export function klondikeJoker(s) {
  let suit = -1;
  for (let i = 0; i < 4; i++) if (s.f[i].length < 13 && (suit < 0 || s.f[i].length < s.f[suit].length)) suit = i;
  if (suit < 0) return null;
  const card = suit * 13 + s.f[suit].length;
  const drop = (pile) => pile.filter((c) => c !== card);
  const f = s.f.slice();
  f[suit] = [...f[suit], card];
  return { ...s, stock: drop(s.stock), waste: drop(s.waste), f, t: s.t.map((col) => flip({ down: drop(col.down), up: drop(col.up) })) };
}

/** Peaks: one uncovered card leaves the table, whatever its rank. The one that opens the most goes first. */
export function peaksJoker(s, isFree) {
  for (let i = 0; i < 28; i++) {
    if (!isFree(s.peaks, i)) continue;
    const peaks = s.peaks.slice();
    peaks[i] = null;
    return { peaks, stock: s.stock, waste: [...s.waste, s.peaks[i]] };
  }
  return null;
}

/** Spider: the longest run gets its next card, taken from any column (never from the stock). */
export function spiderJoker(s, face) {
  const runs = s.t.map((col) => {
    let n = col.up.length ? 1 : 0;
    while (n < col.up.length) {
      const a = face(col.up.at(-n - 1));
      const b = face(col.up.at(-n));
      if (a.rank !== b.rank + 1 || a.suit !== b.suit) break;
      n++;
    }
    return n;
  });
  const order = runs.map((n, i) => i).filter((i) => runs[i]).sort((a, b) => runs[b] - runs[a]);
  for (const i of order) {
    const top = face(s.t[i].up.at(-1));
    if (top.rank === 0) continue;
    const fits = (c) => face(c).rank === top.rank - 1 && face(c).suit === top.suit;
    for (let j = 0; j < s.t.length; j++) {
      if (j === i) continue;
      const card = [...s.t[j].up, ...s.t[j].down].find(fits);
      if (card === undefined) continue;
      const t = s.t.slice();
      t[j] = flip({ down: t[j].down.filter((c) => c !== card), up: t[j].up.filter((c) => c !== card) });
      t[i] = { down: t[i].down, up: [...t[i].up, card] };
      return { ...s, t };
    }
  }
  return null;
}

/** Mixes the hidden cards among their own places. `salt` differs from use to use. */
export function mix(s, salt) {
  const rnd = mulberry32(salt);
  if (s.peaks) {
    const covered = s.peaks.map((c, i) => i).filter((i) => s.peaks[i] !== null && i < 18);
    const pool = shuffle([...covered.map((i) => s.peaks[i]), ...s.stock], rnd);
    if (pool.length < 2) return null;
    const peaks = s.peaks.slice();
    for (const i of covered) peaks[i] = pool.pop();
    return { peaks, waste: s.waste, stock: pool };
  }
  // The turned-over waste of Klondike goes back into the stock; Spider has no waste.
  const stock = s.stock.length + (s.waste?.length ?? 0);
  const pool = shuffle([...s.stock, ...(s.waste ?? []), ...s.t.flatMap((c) => c.down)], rnd);
  if (pool.length < 2) return null;
  const t = s.t.map((col) => ({ down: pool.splice(0, col.down.length), up: col.up }));
  const next = { ...s, stock: pool.splice(0, stock), t };
  if (s.waste) next.waste = [];
  return next;
}
