import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as meta from '../src/meta.js';
import * as events from '../src/events.js';
import { perksFrom } from '../src/packs.js';

const win = { win: true, duel: true, family: 'k', score: 52, max: 52, freezes: 0 };

test('contest: points unlock the free row, the paid row needs this week\'s ticket', () => {
  const w = meta.fresh();
  events.track(w, win, 100, 14);
  assert.equal(w.contest.points, 100);
  assert.ok(events.claimTrack(w, 0, 'free', 14));
  assert.equal(events.claimTrack(w, 0, 'free', 14), null);
  assert.equal(events.claimTrack(w, 0, 'paid', 14), null);
  w.perks = perksFrom([{ item: 'ticket', created: Date.UTC(2026, 11, 29) }]);
  const week = events.weekOf(Date.UTC(2026, 11, 29));
  events.track(w, win, 100, week);
  assert.ok(events.claimTrack(w, 0, 'paid', week));
  events.roll(w, 101, week + 1);
  assert.equal(w.contest.points, 0);
  assert.equal(events.hasTicket(w, week + 1), false);
});

test('tasks fill from games, pay once and reset next day', () => {
  const w = meta.fresh();
  for (let i = 0; i < 3; i++) events.track(w, win, 0, 0);
  assert.ok(events.claimTask(w, 'wins', 0));
  assert.equal(events.claimTask(w, 'wins', 0), null);
  events.roll(w, 6, 0);
  assert.deepEqual(w.tasks.claimed, []);
});

test('an abandoned game earns nothing', () => {
  const w = meta.fresh();
  events.track(w, { ...win, win: false, score: 0 }, 0, 0);
  assert.equal(w.contest.points + w.leaves, 0);
});

test('expedition steps cost energy, the house takes leaves, the seventh tournament pays', () => {
  const w = meta.fresh();
  w.energy = 0;
  assert.equal(events.claimStep(w), null);
  events.track(w, { ...win, kings: 5 }, 0, 0);
  assert.ok(events.claimStep(w));
  assert.equal(events.claimStep(w), null);
  assert.equal(events.build(w, 'house'), 'poor');
  w.leaves = 40;
  assert.equal(events.build(w, 'path'), 'built');
  assert.equal(w.leaves, 0);
  const chests = Array.from({ length: 7 }, () => events.tourneyDone(w));
  assert.equal(chests.filter(Boolean).length, 1);
});

test('energy refills by the hour up to the cap', () => {
  const w = { ...meta.fresh(), energy: 98, energyAt: 1000 };
  events.refill(w, 1000 + 5 * 3600000);
  assert.equal(w.energy, 100);
  w.energy = 140;
  events.refill(w, 1000 + 9 * 3600000);
  assert.equal(w.energy, 140, 'bought energy is not trimmed');
});

test('season needs the pass for its second row; blitz and race pay once', () => {
  const w = meta.fresh();
  const now = Date.now();
  const day = Math.floor(now / 86400000);
  events.roll(w, 0, 0, now);
  w.season.points = 500;
  const month = events.monthOf(now);
  assert.ok(events.claimSeason(w, 0, 'free', month));
  assert.equal(events.claimSeason(w, 0, 'paid', month), null);
  w.blitz.count = 100;
  assert.ok(events.claimBlitz(w, 0, w.blitz.slot));
  assert.equal(events.claimBlitz(w, 0, w.blitz.slot), null);
  assert.equal(events.claimRace(w, day, now), null);
  w.race.km = events.RACE_GOAL;
  assert.ok(events.claimRace(w, day, now));
  assert.equal(events.claimRace(w, day, now), null);
});
