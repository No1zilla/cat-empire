import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GAMES } from '../src/games/index.js';
import { mix } from '../src/games/boosters.js';
import { judge } from '../server/referee.js';

const cards = (s) =>
  [
    ...(s.stock ?? []),
    ...(s.waste ?? []),
    ...(s.f?.flat() ?? []),
    ...(s.done?.flat() ?? []),
    ...(s.peaks?.filter((c) => c !== null) ?? []),
    ...(s.t?.flatMap((c) => [...c.down, ...c.up]) ?? [])
  ].sort((a, b) => a - b);

for (const [id, G] of Object.entries(GAMES)) {
  test(`${id}: joker and shuffle keep every card`, () => {
    const s = G.deal(12345);
    const mixed = mix(s, 7);
    assert.deepEqual(cards(mixed), cards(s));
    assert.notDeepEqual(mixed, s);
    assert.deepEqual(mix(s, 7), mixed, 'same salt, same result');
    const helped = G.joker(s);
    if (helped) assert.deepEqual(cards(helped), cards(s));
    else assert.equal(G.family, 's', 'only spider may find nothing to add');
  });
}

test('the server replays boosters and caps them', () => {
  const game = { mode: 'k', seed: 12345, kind: 'solo' };
  const moves = [[1000, { from: 'joker' }], [2000, { from: 'shuffle' }], [3000, { from: 'joker' }]];
  assert.equal(judge(game, { moves, endAt: 3000 }, 60000, null).score, 2);
  const four = Array.from({ length: 4 }, (_, i) => [(i + 1) * 1000, { from: 'joker' }]);
  assert.throws(() => judge(game, { moves: four, endAt: 4000 }, 60000, null), /joker/);
});

test('jokers alone finish klondike', () => {
  let s = GAMES.k.deal(9);
  for (let i = 0; i < 52; i++) s = GAMES.k.joker(s);
  assert.equal(GAMES.k.score(s), 52);
  assert.equal(GAMES.k.joker(s), null);
});
