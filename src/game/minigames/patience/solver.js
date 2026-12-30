// Depth-first solver. Used to deal only winnable games, to give hints that lead to a win,
// and to pace the practice bot. Deterministic: same input, same answer on every device.
import { apply, deal, rankOf, score, suitOf } from './engine.js';

const key = (s) =>
  `${s.stock.join()}|${s.waste.join()}|${s.f.map((p) => p.length)}|` +
  s.t.map((c) => `${c.down.length}:${c.up.join()}`).sort().join(';');

/** Candidate moves, most promising first. */
export function moves(s) {
  const out = [];
  const add = (rank, m) => out.push([rank, m]);
  const sources = ['w', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];

  for (const from of sources) {
    const m = { from, to: 'f' };
    if (apply(s, m)) add(0, m);
  }
  for (let a = 0; a < 7; a++) {
    const col = s.t[a];
    for (let n = 1; n <= col.up.length; n++) {
      const whole = n === col.up.length;
      // Splitting a run is only useful when it frees a card for the foundation.
      if (!whole) {
        const under = col.up[col.up.length - n - 1];
        if (s.f[suitOf(under)].length !== rankOf(under)) continue;
      }
      for (let b = 0; b < 7; b++) {
        const m = { from: `t${a}`, to: `t${b}`, n };
        if (!apply(s, m)) continue;
        if (whole && !col.down.length && !s.t[b].up.length) continue; // king between empty columns
        add(whole && col.down.length ? 1 : 3, m);
      }
    }
  }
  for (let b = 0; b < 7; b++) {
    const m = { from: 'w', to: `t${b}` };
    if (apply(s, m)) add(2, m);
  }
  if (apply(s, { from: 'd' })) add(4, { from: 'd' });

  return out.sort((x, y) => x[0] - y[0]).map((x) => x[1]);
}

/** @returns {Array|null} moves that win from this state, or null if none found within the limit. */
export function solve(start, limit = 20000) {
  const seen = new Set([key(start)]);
  const path = [];
  const stack = [{ s: start, list: moves(start), i: 0 }];
  let nodes = 0;
  while (stack.length && nodes < limit) {
    const top = stack.at(-1);
    if (score(top.s) === 52) return path;
    if (top.i >= top.list.length) {
      stack.pop();
      path.pop();
      continue;
    }
    const m = top.list[top.i++];
    const next = apply(top.s, m);
    const k = key(next);
    if (seen.has(k)) continue;
    seen.add(k);
    nodes++;
    path.push(m);
    stack.push({ s: next, list: moves(next), i: 0 });
  }
  return null;
}

/** First seed at or after `from` that the solver can beat. */
export function winnableSeed(from, draw = 1) {
  for (let seed = from >>> 0; ; seed = (seed + 1) >>> 0) {
    if (solve(deal(seed, draw))) return seed;
  }
}
