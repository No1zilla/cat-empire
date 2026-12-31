// Копия правил и решателя косынки из src/game/minigames/patience (rng, engine, solver):
// сервер деплоится один и до ../src не дотянется. Правишь правила там — правь и здесь.
// Карта 0..51: масть = c / 13, ранг = c % 13 (0 — туз). Состояние не мутируется.

const suitOf = (c) => Math.floor(c / 13);
const rankOf = (c) => c % 13;
const isRed = (c) => suitOf(c) < 2;

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deal(seed, draw = 1) {
  const rnd = mulberry32(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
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

function picked(s, from, n = 1) {
  if (from === 'w') return s.waste.slice(-1);
  const i = Number(from[1]);
  if (from[0] === 'f') return s.f[i].slice(-1);
  return n <= s.t[i].up.length ? s.t[i].up.slice(-n) : [];
}

/** @returns {object|null} следующее состояние или null, если так ходить нельзя. */
export function apply(s, m) {
  if (m.from === 'd') {
    if (s.stock.length) {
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

const stateKey = (s) =>
  `${s.stock.join()}|${s.waste.join()}|${s.f.map((p) => p.length)}|` +
  s.t.map((c) => `${c.down.length}:${c.up.join()}`).sort().join(';');

function moves(s) {
  const out = [];
  const add = (rank, m) => out.push([rank, m]);
  for (const from of ['w', 't0', 't1', 't2', 't3', 't4', 't5', 't6']) {
    const m = { from, to: 'f' };
    if (apply(s, m)) add(0, m);
  }
  for (let a = 0; a < 7; a++) {
    const col = s.t[a];
    for (let n = 1; n <= col.up.length; n++) {
      const whole = n === col.up.length;
      if (!whole) {
        const under = col.up[col.up.length - n - 1];
        if (s.f[suitOf(under)].length !== rankOf(under)) continue;
      }
      for (let b = 0; b < 7; b++) {
        const m = { from: `t${a}`, to: `t${b}`, n };
        if (!apply(s, m)) continue;
        if (whole && !col.down.length && !s.t[b].up.length) continue;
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

function solvable(start, limit = 20000) {
  const seen = new Set([stateKey(start)]);
  const stack = [{ s: start, list: moves(start), i: 0 }];
  let nodes = 0;
  while (stack.length && nodes < limit) {
    const top = stack.at(-1);
    if (score(top.s) === 52) return true;
    if (top.i >= top.list.length) {
      stack.pop();
      continue;
    }
    const next = apply(top.s, top.list[top.i++]);
    const key = stateKey(next);
    if (seen.has(key)) continue;
    seen.add(key);
    nodes++;
    stack.push({ s: next, list: moves(next), i: 0 });
  }
  return false;
}

/** Первое зерно от `from`, расклад которого решатель собирает. Долгий: только в своём потоке. */
export function winnableSeed(from) {
  for (let seed = from >>> 0; ; seed = (seed + 1) >>> 0) {
    if (solvable(deal(seed))) return seed;
  }
}
