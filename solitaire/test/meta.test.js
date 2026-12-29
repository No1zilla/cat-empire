import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as meta from '../src/meta.js';
import { perksFrom } from '../src/packs.js';

test('daily gift: once a day, the week advances, a missed day starts over', () => {
  const w = meta.fresh();
  assert.equal(meta.claimGift(w, 100).step, 0);
  assert.equal(meta.claimGift(w, 100), null);
  assert.equal(meta.claimGift(w, 101).step, 1);
  assert.equal(meta.claimGift(w, 105).step, 0);
});

test('shop: cannot overspend, skins are bought once and then only selected', () => {
  const w = meta.fresh();
  assert.equal(meta.buy(w, 'table-wine'), 'poor');
  assert.equal(w.coins, 150);
  w.coins = 1000;
  assert.equal(meta.buy(w, 'table-wine'), 'bought');
  assert.equal(meta.buy(w, 'table-emerald'), 'selected');
  assert.equal(meta.buy(w, 'table-wine'), 'selected');
  assert.equal(w.coins, 400);
  assert.equal(meta.buy(w, 'nonsense'), null);
});

test('streak raises the reward and a loss resets it', () => {
  const w = meta.fresh();
  assert.equal(meta.record(w, 'win'), 20);
  assert.equal(meta.record(w, 'win'), 25);
  meta.record(w, 'lose');
  assert.equal(w.streak, 0);
  assert.equal(w.best, 2);
});

test('a server grant is applied once', () => {
  const w = meta.fresh();
  assert.equal(meta.receive(w, [{ id: 1, coins: 500 }]), 1);
  assert.equal(meta.receive(w, [{ id: 1, coins: 500 }]), 0);
  assert.equal(w.coins, 650);
});

test('a damaged save falls back to a fresh wallet', () => {
  assert.deepEqual(meta.load({ getItem: () => '{oops' }), meta.fresh());
});

test('the pass doubles rewards and removes ads until it runs out', () => {
  const w = meta.fresh();
  assert.equal(meta.adFree(w), false);
  w.perks = perksFrom([{ item: 'pass', created: Date.now() }]);
  assert.equal(meta.adFree(w), true);
  assert.equal(meta.record(w, 'win'), 40);
  meta.claimGift(w, 100);
  assert.equal(w.coins, 150 + 40 + 60);
  assert.equal(meta.hasPass(w, Date.now() + 31 * 86400000), false);
});

test('timed perks stack, one-off offers are remembered', () => {
  const p = perksFrom([{ item: 'jack', created: 1000 }, { item: 'jack', created: 2000 }, { item: 'starter', created: 3000 }, { item: 'gone', created: 1 }]);
  assert.equal(p.freeEntryUntil, 1000 + 3 * 3600000);
  assert.equal(p.shieldUntil, p.freeEntryUntil);
  assert.deepEqual(p.bought, ['starter']);
});

test('only an unused wallet takes the server copy', () => {
  const saved = { ...meta.fresh(), games: 4, coins: 900, grants: [7] };
  const empty = meta.fresh();
  assert.equal(meta.restore(empty, saved), true);
  assert.equal(empty.coins, 900);
  assert.equal(meta.restore({ ...meta.fresh(), games: 1 }, saved), false);
  assert.equal(meta.restore(meta.fresh(), null), false);
  assert.equal(meta.restore(meta.fresh(), meta.fresh()), false);
});
