// Klondike draw three and Spider with two or four suits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/games/index.js';
import { decode, encode, botRecording } from '../src/duel.js';

const cardsOf = (s) => [...s.stock, ...s.waste, ...s.f.flat(), ...s.t.flatMap((c) => [...c.down, ...c.up])];

test('draw three turns three cards, keeps every card and recycles in the same order', () => {
  const G = GAMES.k3;
  let s = G.deal(5);
  const stock = [...s.stock];
  s = G.apply(s, { from: 'd' });
  assert.equal(s.waste.length, 3);
  assert.equal(s.waste.at(-1), stock.at(-3), 'the third card turned is on top');
  while (s.stock.length) s = G.apply(s, { from: 'd' });
  assert.equal(s.waste.length, 24);
  s = G.apply(s, { from: 'd' });
  assert.deepEqual(s.stock, stock);
  assert.equal(new Set(cardsOf(s)).size, 52);
});

test('a draw-three deal is winnable by its own rules', () => {
  const G = GAMES.k3;
  const seed = G.seed(100);
  let s = G.deal(seed);
  for (const m of G.solve(s)) {
    s = G.apply(s, m);
    assert.ok(s, 'every solver move is legal');
    assert.equal(s.draw, 3);
  }
  assert.equal(G.score(s), 52);
});

test('spider suit counts', () => {
  for (const [id, suits] of [['s', 1], ['s2', 2], ['s4', 4]]) {
    const G = GAMES[id];
    const count = {};
    for (let c = 0; c < 104; c++) count[G.face(c).suit] = (count[G.face(c).suit] ?? 0) + 1;
    assert.equal(Object.keys(count).length, suits, id);
    assert.ok(Object.values(count).every((n) => n === 104 / suits), id);
  }
});

test('in two-suit spider a mixed run does not move together', () => {
  const G = GAMES.s2;
  // Cards 0..12 are spades, 13..25 hearts; rank = card % 13.
  const empty = { down: [], up: [] };
  const s = { stock: [], done: [], t: [{ down: [], up: [6, 18] }, { down: [], up: [33] }, ...Array(8).fill(empty)] };
  assert.equal(G.apply(s, { from: 't0', to: 't2', n: 2 }), null, '7 of spades + 6 of hearts is not one run');
  assert.ok(G.apply(s, { from: 't0', to: 't2', n: 1 }));
});

test('new variants travel in challenge links and get a bot', () => {
  for (const id of ['k3', 's2', 's4']) {
    const seed = GAMES[id].seed(9);
    const rec = botRecording(id, seed);
    assert.ok(rec.events.length > 0, id);
    assert.equal(decode(encode({ mode: id, seed, name: 'A', events: rec.events })).mode, id);
  }
});

test('a table is called stuck only when nothing legal is left', async () => {
  const { GAMES } = await import('../src/games/index.js');
  // Nothing the hint likes here (splitting a run), yet the move is legal.
  const empty = () => ({ down: [], up: [] });
  const s = { stock: [], done: [], t: [{ down: [], up: [5, 4] }, { down: [], up: [18] }, ...Array.from({ length: 8 }, () => ({ down: [], up: [0] }))] };
  assert.equal(GAMES.s.stuck(s), false);
  const dead = { stock: [], done: [], t: Array.from({ length: 10 }, () => ({ down: [], up: [0] })) };
  assert.equal(GAMES.s.stuck(dead), true);
  assert.equal(GAMES.s.stuck({ stock: [], done: [], t: [{ down: [], up: [0] }, ...Array.from({ length: 9 }, empty)] }), true);
});
