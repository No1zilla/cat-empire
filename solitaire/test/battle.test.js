import { test } from 'node:test';
import assert from 'node:assert/strict';
import { advance, bout, dealt, FIGHT_HP, fresh, HEARTS, knockout, measure, RIVALS, strike, verdict } from '../src/battle.js';
import { GAMES } from '../src/games/index.js';

const zina = RIVALS[0];

test('a fresh deal has nothing to hit with', () => {
  assert.deepEqual(measure(GAMES.k.deal(1)), { home: 0, open: 0 });
});

test('a revealed card hits for 1, a card sent home for 2', () => {
  const b = fresh(zina);
  assert.deepEqual(strike(b, { home: 0, open: 1 }), { damage: 1, counter: false });
  assert.deepEqual(strike(b, { home: 1, open: 1 }), { damage: 2, counter: false });
  assert.equal(b.hp, zina.hp - 3);
});

test('undoing and redoing a move does not hit twice', () => {
  const b = fresh(zina);
  strike(b, { home: 1, open: 1 });
  assert.equal(strike(b, { home: 0, open: 0 }), null);
  assert.equal(strike(b, { home: 1, open: 1 }), null);
});

test('new progress during a wind-up doubles and cancels the trick', () => {
  const b = fresh(zina);
  assert.equal(advance(b, zina.first), 'swing');
  assert.deepEqual(strike(b, { home: 0, open: 1 }), { damage: 2, counter: true });
  assert.equal(b.swing, null);
  assert.equal(b.next, zina.every);
  assert.equal(b.hearts, HEARTS);
});

test('an unanswered wind-up costs a heart, and three lose the fight', () => {
  const b = fresh(zina);
  for (let i = 0; i < HEARTS; i++) {
    advance(b, b.next);
    assert.equal(verdict(b), null);
    assert.equal(advance(b, zina.warn), 'hit');
  }
  assert.equal(verdict(b), 'lose');
});

test('the fight is won by emptying the rival or clearing the table', () => {
  const b = fresh(zina);
  assert.equal(verdict(b, true), 'win');
  strike(b, { home: zina.hp, open: 0 });
  assert.equal(b.hp, 0);
  assert.equal(verdict(b), 'win');
});

const half = FIGHT_HP / 2;
const fightAt = (mine, theirs, elapsed, more = {}) => bout({ mine, theirs, elapsed, theirEnd: 200000, round: 300000, ...more });

test('between people, the first to deal the full damage wins', () => {
  const mine = [[1000, half], [5000, half]];
  const theirs = [[2000, half], [4000, half]];
  assert.equal(dealt(mine, 4999), half);
  assert.equal(fightAt(mine, theirs, 3000), null);
  assert.equal(fightAt(mine, theirs, 6000), 'lose');
  assert.equal(fightAt(theirs, mine, 6000), 'win');
  assert.equal(fightAt(mine, mine, 6000), 'draw');
});

test('a lead counts once their recording stops or the round ends; giving up loses', () => {
  assert.equal(fightAt([[1000, 10]], [[1000, 5]], 100000), null);
  assert.equal(fightAt([[1000, 10]], [[1000, 5]], 200000), 'win');
  assert.equal(fightAt([[1000, 5]], [[1000, 10]], 200000), null);
  assert.equal(fightAt([[1000, 5]], [[1000, 10]], 300000), 'lose');
  assert.equal(fightAt([[1000, 10]], [[1000, 5]], 100000, { gaveUp: true }), 'lose');
});

test('the knockout moment is the blow that completes the damage', () => {
  assert.equal(knockout([[100, FIGHT_HP - 1], [250, 1], [400, 5]]), 250);
  assert.equal(knockout([[100, FIGHT_HP - 1]]), Infinity);
});
