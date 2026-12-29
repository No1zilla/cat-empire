// Cards must stay on the board on every screen, including the longest columns a game can produce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/games/index.js';

// Board sizes: small phone, common phones, big phone, phone sideways, VK desktop frame, tablet.
const BOARDS = [[320, 450], [360, 520], [375, 660], [430, 780], [640, 250], [720, 420], [720, 600], [720, 900]];

const inside = (game, state, width, height, label) => {
  const { cards, cw, ch } = game.layout(state, width, height);
  for (const c of cards) {
    assert.ok(c.x >= -1 && c.x + cw <= width + 1 && c.y >= -4 && c.y + ch <= height + 1, `${label} ${width}x${height}: card at ${c.x | 0},${c.y | 0} size ${cw | 0}x${ch | 0}`);
  }
};

test('a fresh deal fits every screen', () => {
  for (const [w, h] of BOARDS) for (const game of Object.values(GAMES)) inside(game, game.deal(11), w, h, game.id);
});

test('the longest Klondike column fits every screen', () => {
  const s = GAMES.k.deal(11);
  s.t[6] = { down: [0, 1, 2, 3, 4, 5], up: Array.from({ length: 13 }, (_, i) => i + 13) };
  for (const [w, h] of BOARDS) {
    const { cards, ch } = GAMES.k.layout(s, w, h);
    const lowest = Math.max(...cards.map((c) => c.y + ch));
    assert.ok(lowest <= h + 1, `${w}x${h}: bottom ${lowest | 0}`);
  }
});

test('a very long Spider column fits every screen', () => {
  const s = GAMES.s.deal(11);
  s.t[0] = { down: [0, 1, 2, 3, 4], up: Array.from({ length: 30 }, (_, i) => i + 5) };
  for (const [w, h] of BOARDS) {
    const { cards, ch } = GAMES.s.layout(s, w, h);
    const lowest = Math.max(...cards.map((c) => c.y + ch));
    assert.ok(lowest <= h + 1, `${w}x${h}: bottom ${lowest | 0}`);
  }
});

test('the Klondike waste never slides under the stock', () => {
  for (const game of [GAMES.k, GAMES.k3]) {
    for (let held = 1; held <= 5; held++) {
      const dealt = game.deal(11);
      const s = { ...dealt, waste: dealt.stock.slice(0, held), stock: dealt.stock.slice(held) };
      for (const [w, h] of BOARDS) {
        const { cards, cw } = game.layout(s, w, h);
        const top = cards.find((c) => c.from === 'w');
        const stock = Math.min(...cards.filter((c) => c.from === 'd').map((c) => c.x));
        assert.ok(top.x + cw <= stock, `${game.id} ${held} in waste, ${w}x${h}`);
      }
    }
  }
});
