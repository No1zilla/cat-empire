import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, deal, score } from '../src/engine.js';
import { solve, winnableSeed } from '../src/solver.js';
import { botRecording, decode, encode, FREEZE_MS, outcome, replayAt, rivalClock, ROUND_MS } from '../src/duel.js';
import { GAMES } from '../src/games/index.js';
import { COVERS } from '../src/games/peaks.js';

const cardsOf = (s) => [...s.stock, ...s.waste, ...s.f.flat(), ...s.t.flatMap((c) => [...c.down, ...c.up])];

test('deal is reproducible and holds 52 different cards', () => {
  assert.deepEqual(deal(7), deal(7));
  assert.equal(new Set(cardsOf(deal(7))).size, 52);
});

test('illegal moves are refused and the state is not mutated', () => {
  const s = deal(1);
  const copy = structuredClone(s);
  assert.equal(apply(s, { from: 't0', to: 't0' }), null);
  assert.equal(apply(s, { from: 'w', to: 'f' }), null);
  apply(s, { from: 'd' });
  assert.deepEqual(s, copy);
});

test('a winnable deal is really winnable, move by move', () => {
  for (const start of [1, 1000, 424242]) {
    let s = deal(winnableSeed(start));
    for (const m of solve(s)) {
      s = apply(s, m);
      assert.ok(s, 'solver produced an illegal move');
      assert.equal(cardsOf(s).length, 52);
    }
    assert.equal(score(s), 52);
  }
});

test('TriPeaks: covering is consistent and a dealt seed can be cleared', () => {
  const game = GAMES.p;
  assert.equal(COVERS.length, 28);
  assert.deepEqual([...new Set(COVERS.flat())].sort((a, b) => a - b), Array.from({ length: 25 }, (_, i) => i + 3));
  let s = game.deal(game.seed(99));
  for (const m of game.solve(s)) s = game.apply(s, m);
  assert.equal(game.score(s), 28);
});

test('Spider: every card stays on the table through many moves, and a full run is collected', () => {
  const game = GAMES.s;
  let s = game.deal(3);
  const count = (x) => x.stock.length + x.done.flat().length + x.t.reduce((n, c) => n + c.down.length + c.up.length, 0);
  assert.equal(count(s), 104);
  for (let i = 0; i < 200; i++) {
    const move = game.hint(s);
    if (!move) break;
    s = game.apply(s, move);
    assert.ok(s, 'hint produced an illegal move');
    assert.equal(count(s), 104);
  }
  // King..2 in one column, ace in another: moving the ace completes the run.
  const run = Array.from({ length: 12 }, (_, i) => 12 - i);
  const t = Array.from({ length: 10 }, () => ({ down: [], up: [] }));
  t[0] = { down: [20], up: run };
  t[1] = { down: [], up: [13] };
  const next = game.apply({ stock: [], done: [], t }, { from: 't1', to: 't0', n: 1 });
  assert.equal(game.score(next), 1);
  assert.deepEqual(next.t[0], { down: [], up: [20] });
});

test('every layout places every card inside the board', () => {
  for (const game of Object.values(GAMES)) {
    const { cards, cw } = game.layout(game.deal(5), 375, 600);
    assert.equal(cards.length, game.cards, game.id);
    assert.equal(new Set(cards.map((c) => c.id)).size, game.cards);
    for (const c of cards) assert.ok(c.x >= -1 && c.x + cw <= 376 && c.y >= 0 && c.y < 600, `${game.id} ${c.x},${c.y}`);
  }
});

test('recording survives the trip through a link, for every game', () => {
  for (const mode of Object.keys(GAMES)) {
    const rec = botRecording(mode, GAMES[mode].seed(5));
    const back = decode(encode({ ...rec, name: 'Маша.К' }));
    assert.equal(back.mode, mode);
    assert.equal(back.seed, rec.seed);
    assert.equal(back.name, 'Маша.К');
    assert.deepEqual(back.events, rec.events);
    assert.equal(replayAt(back.events, Infinity).score, GAMES[mode].max, mode);
    assert.equal(replayAt(back.events, 0).score, 0);
  }
});

test('broken links are rejected', () => {
  const bad = ['', 'x', '1.a.b.', '2.z.a.b.', '2.k.!.b.', '2.k.a.%.', '2.k.a.b.zz', `2.k.a.b.${'1A'.repeat(1500)}`, '2.__proto__.a.b.'];
  for (const link of bad) assert.equal(decode(link), null, link);
});

test('duel outcome and freeze clock', () => {
  assert.equal(outcome({ mine: 52, theirs: 40, elapsed: 1000 }), 'win');
  assert.equal(outcome({ mine: 40, theirs: 52, elapsed: 1000 }), 'lose');
  assert.equal(outcome({ mine: 10, theirs: 5, elapsed: 1000 }), null);
  assert.equal(outcome({ mine: 10, theirs: 5, elapsed: ROUND_MS }), 'win');
  assert.equal(outcome({ mine: 5, theirs: 5, elapsed: ROUND_MS }), 'draw');
  assert.equal(outcome({ mine: 30, theirs: 5, elapsed: 1000, gaveUp: true }), 'lose');
  assert.equal(outcome({ mine: 28, theirs: 5, elapsed: 1000, max: 28, round: 9999 }), 'win');
  assert.equal(rivalClock(50000, [10000]), 50000 - FREEZE_MS);
  assert.equal(rivalClock(15000, [10000]), 10000);
  assert.equal(rivalClock(5000, []), 5000);
});
