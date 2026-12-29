// Klondike as a "game module": rules from engine.js plus where every card sits on screen.
import { apply, bestTarget, deal, picked, rankOf, score, suitOf } from '../engine.js';
import { moves, solve, winnableSeed } from '../solver.js';
import { columns, fit } from './layout.js';
import { klondikeJoker } from './boosters.js';

const rules = (draw) => ({
  id: draw === 1 ? 'k' : 'k3',
  family: 'k',
  title: draw === 1 ? 'Косынка' : 'Косынка по 3',
  variant: draw === 1 ? 'По 1 карте' : 'По 3 карты',
  max: 52,
  roundMs: 5 * 60 * 1000,
  cards: 52,
  face: (c) => ({ rank: rankOf(c), suit: suitOf(c) }),
  deal: (seed) => deal(seed, draw),
  apply,
  joker: klondikeJoker,
  score,
  picked,
  seed: (from) => winnableSeed(from, draw),
  solve,

  best(s, from, n) {
    if (from === 'd') return { from };
    const to = bestTarget(s, from, n);
    return to ? { from, to, n } : null;
  },

  hint: (s) => solve(s)?.[0] ?? moves(s)[0] ?? null,
  // Stuck: going through the whole stock turns up nothing but more drawing.
  stuck: (s) => {
    let table = s;
    for (let i = 0; table && i < s.stock.length + s.waste.length + 2; i++) {
      if (moves(table).some((move) => move.from !== 'd')) return false;
      // Taking a card back off a suit pile is a move too.
      if ([0, 1, 2, 3].some((f) => [0, 1, 2, 3, 4, 5, 6].some((t) => apply(table, { from: `f${f}`, to: `t${t}` })))) return false;
      table = apply(table, { from: 'd' });
    }
    return true;
  },

  /** Suits of the cards a move put home (+1) or took back (-1). */
  events(prev, next) {
    const out = [];
    for (let suit = 0; suit < 4; suit++) {
      const diff = next.f[suit].length - prev.f[suit].length;
      for (let i = 0; i < Math.abs(diff); i++) out.push({ suit, d: Math.sign(diff) });
    }
    return out;
  },

  layout(s, width, height) {
    const { cw, ch, gap, x } = columns(width, 7, height, 7.5);
    const cards = [];
    const slots = [];
    const zones = [];
    const top = gap;

    for (let i = 0; i < 4; i++) {
      slots.push({ x: x(i), y: top, label: i, kind: 'suit' });
      zones.push({ to: 'f', x: x(i), y: top, w: cw, h: ch });
      s.f[i].forEach((id, k) =>
        cards.push({ id, x: x(i), y: top, z: k + 1, up: true, from: k === s.f[i].length - 1 ? `f${i}` : null, n: 1 })
      );
    }

    s.waste.forEach((id, k) => {
      const depth = s.waste.length - 1 - k; // 0 = top card
      // The top card stays on the pile's own place and older ones peek out to the left, never under the stock.
      const shift = -Math.min(depth, 2);
      cards.push({ id, x: x(5) + shift * cw * 0.34, y: top, z: k + 1, up: true, from: depth === 0 ? 'w' : null, n: 1 });
    });

    slots.push({ x: x(6), y: top, kind: s.waste.length ? 'recycle' : 'empty', from: 'd' });
    s.stock.forEach((id, k) => {
      const lift = Math.min(3, Math.floor(k / 6));
      cards.push({ id, x: x(6), y: top - lift, z: k + 1, up: false, from: 'd', n: 1, count: k === s.stock.length - 1 ? s.stock.length : 0 });
    });

    const y0 = top + ch + gap * 3;
    s.t.forEach((col, i) => {
      slots.push({ x: x(i), y: y0, kind: 'king' });
      zones.push({ to: `t${i}`, x: x(i), y: y0, w: cw, h: height - y0 });
      const { down, up } = fit(col.down.length, col.up.length, ch, height - y0);
      let y = y0;
      col.down.forEach((id, k) => {
        cards.push({ id, x: x(i), y, z: k + 1, up: false, from: null });
        y += down;
      });
      col.up.forEach((id, k) => {
        cards.push({ id, x: x(i), y, z: col.down.length + k + 1, up: true, from: `t${i}`, n: col.up.length - k });
        y += up;
      });
    });

    return { cw, ch, cards, slots, zones };
  }
});

export const klondike = rules(1);
export const klondike3 = rules(3);
