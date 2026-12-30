// Klondike, draw one or three (`state.draw`). Card = 0..51: suit = c / 13 (0 ♥, 1 ♦, 2 ♣, 3 ♠), rank = c % 13 (0 = ace).

import { mulberry32, shuffle } from './rng.js';

export const suitOf = (c) => Math.floor(c / 13);
export const rankOf = (c) => c % 13;
const isRed = (c) => suitOf(c) < 2;

/** Same seed, same deal, on every device. */
export function deal(seed, draw = 1) {
  const deck = shuffle(Array.from({ length: 52 }, (_, i) => i), mulberry32(seed));
  const t = [];
  for (let i = 0; i < 7; i++) t.push({ down: deck.splice(0, i), up: deck.splice(0, 1) });
  return { stock: deck, waste: [], f: [[], [], [], []], t, draw };
}

export const score = (s) => s.f[0].length + s.f[1].length + s.f[2].length + s.f[3].length;

const fitsTableau = (card, col) => {
  const top = col.up.at(-1);
  if (top === undefined) return col.down.length === 0 && rankOf(card) === 12;
  return rankOf(card) === rankOf(top) - 1 && isRed(card) !== isRed(top);
};

const fitsFoundation = (card, s) => s.f[suitOf(card)].length === rankOf(card);

/** Cards that would travel with the move; empty when the source has nothing to give. */
export function picked(s, from, n = 1) {
  if (from === 'w') return s.waste.slice(-1);
  const i = Number(from[1]);
  if (from[0] === 'f') return s.f[i].slice(-1);
  return n <= s.t[i].up.length ? s.t[i].up.slice(-n) : [];
}

/**
 * Move: { from: 'd' } draws or recycles; { from: 'w'|'t0'..'t6'|'f0'..'f3', to: 'f'|'t0'..'t6', n }.
 * Returns the next state, or null when the move is illegal. Never mutates the input.
 */
export function apply(s, m) {
  if (m.from === 'd') {
    if (s.stock.length) {
      // The last card turned over lies on top, exactly as when dealing by hand.
      const n = Math.min(s.draw, s.stock.length);
      return { ...s, stock: s.stock.slice(0, -n), waste: [...s.waste, ...s.stock.slice(-n).reverse()] };
    }
    return s.waste.length ? { ...s, stock: [...s.waste].reverse(), waste: [] } : null;
  }

  const n = m.n || 1;
  const cards = picked(s, m.from, n);
  if (!cards.length || m.from === m.to) return null;

  if (m.to === 'f') {
    if (m.from[0] === 'f' || cards.length !== 1 || !fitsFoundation(cards[0], s)) return null;
  } else if (!fitsTableau(cards[0], s.t[Number(m.to[1])])) {
    return null;
  }

  const next = { ...s, f: s.f.slice(), t: s.t.slice() };
  if (m.from === 'w') {
    next.waste = s.waste.slice(0, -1);
  } else if (m.from[0] === 'f') {
    const i = Number(m.from[1]);
    next.f[i] = s.f[i].slice(0, -1);
  } else {
    const i = Number(m.from[1]);
    const up = s.t[i].up.slice(0, -n);
    const down = s.t[i].down;
    next.t[i] = up.length || !down.length ? { down, up } : { down: down.slice(0, -1), up: [down.at(-1)] };
  }

  if (m.to === 'f') {
    const i = suitOf(cards[0]);
    next.f[i] = [...s.f[i], cards[0]];
  } else {
    const i = Number(m.to[1]);
    next.t[i] = { down: next.t[i].down, up: [...next.t[i].up, ...cards] };
  }
  return next;
}

/** Where a tapped card should go: foundation first, then a column that is not a pointless shuffle. */
export function bestTarget(s, from, n = 1) {
  if (from[0] !== 'f' && n === 1 && apply(s, { from, to: 'f' })) return 'f';
  const cards = picked(s, from, n);
  if (!cards.length) return null;
  const kingAlreadyHome =
    from[0] === 't' && rankOf(cards[0]) === 12 && n === s.t[Number(from[1])].up.length &&
    !s.t[Number(from[1])].down.length;
  let empty = null;
  for (let i = 0; i < 7; i++) {
    const to = `t${i}`;
    if (!apply(s, { from, to, n })) continue;
    if (s.t[i].up.length) return to;
    if (!kingAlreadyHome) empty ??= to;
  }
  return empty;
}
