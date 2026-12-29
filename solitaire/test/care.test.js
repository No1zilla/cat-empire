import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as care from '../src/care.js';
import * as meta from '../src/meta.js';
import { sendReminders, TEXTS } from '../server/notify.js';
import { createApp } from '../server/app.js';

test('rewarded ads have a daily limit', () => {
  const w = meta.fresh();
  for (let i = 0; i < care.AD_CAP; i++) care.useAd(w, 5);
  assert.equal(care.adsLeft(w, 5), 0);
  assert.equal(care.adsLeft(w, 6), care.AD_CAP);
});

test('newcomers see no full-screen ads', () => {
  const w = meta.fresh();
  w.games = 9;
  assert.equal(care.showAd(w), false);
  w.games = 12;
  assert.equal(care.showAd(w), true);
  w.perks.noAds = true;
  assert.equal(care.showAd(w), false);
});

test('a present waits for someone back after a break, once', () => {
  const w = meta.fresh();
  assert.equal(care.visit(w, 100), null);
  assert.equal(care.visit(w, 102), null);
  assert.deepEqual(care.visit(w, 110), care.WELCOME);
  assert.equal(care.visit(w, 110), null);
  assert.equal(w.coins, 250);
});

test('a saved streak costs one save', () => {
  const w = meta.fresh();
  assert.equal(care.saveStreak(w, 4), true);
  assert.equal(w.streak, 4);
  assert.equal(care.saveStreak(w, 4), false);
});

test('one suggestion at a time, the streak first, each of the others once', () => {
  const w = meta.fresh();
  Object.assign(w, { wins: 3, games: 5 });
  const where = { inVk: true, paid: true, notifications: false, favorite: false };
  assert.equal(care.nextCard(w, { ...where, lost: 3 }), 'streak');
  const offered = [];
  for (let card; (card = care.nextCard(w, where)); ) {
    offered.push(card);
    w.seen[card] = true;
  }
  assert.deepEqual(offered, ['remind', 'starter', 'favorite']);
  assert.equal(care.nextCard(meta.fresh(), where), null, 'nothing is asked of a first-timer');
});

test('reminders: only those who asked, in daytime, rarely, and they stop without an answer', async () => {
  let now = Date.UTC(2026, 0, 10, 9); // noon in Moscow
  const app = createApp({ secret: '', allowGuests: true, now: () => now });
  await new Promise((resolve) => app.listen(0, resolve));
  const base = `http://127.0.0.1:${app.address().port}/api`;
  const headers = { 'content-type': 'application/json', 'x-guest': 'a'.repeat(24) };
  const post = (path, body) => fetch(`${base}/${path}`, { method: 'POST', headers, body: JSON.stringify(body) });

  assert.equal((await post('remind', { on: true })).status, 409, 'hello comes first');
  await post('hello', { name: 'А' });
  assert.equal((await post('track', { name: 'game' })).status, 200);
  assert.equal((await post('track', { name: 'anything' })).status, 400);
  assert.equal((await post('support', { text: 'не работает звук' })).status, 200);
  assert.equal((await post('support', { text: 'ой' })).status, 400);
  await post('support', { text: 'второе сообщение' });
  await post('support', { text: 'третье сообщение' });
  assert.equal((await post('support', { text: 'четвёртое сообщение' })).status, 429);
  await post('remind', { on: true });
  app.close();

  // Guests have no VK account to notify, so the sender is checked on rows of its own.
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE reminders(player TEXT PRIMARY KEY, enabled INTEGER, seen INTEGER, sent INTEGER DEFAULT 0, unanswered INTEGER DEFAULT 0, total INTEGER DEFAULT 0);
    INSERT INTO reminders(player, enabled, seen) VALUES('vk:1', 1, 0), ('vk:2', 0, 0), ('g:x', 1, 0)`);
  const sent = [];
  const fetchImpl = async (url, { body }) => (sent.push([body.get('user_ids'), body.get('message')]), { json: async () => ({ response: '1' }) });
  const run = () => sendReminders(db, { key: 'test', now, fetchImpl });

  assert.equal(await run(), 1);
  assert.equal(await run(), 0, 'not twice in a row');
  for (let day = 0; day < 10; day++) {
    now += 2 * 86400000;
    await run();
  }
  assert.deepEqual(sent.map((s) => s[0]), ['1', '1', '1'], 'gives up after three unanswered');
  assert.deepEqual(sent.map((s) => s[1]), TEXTS);

  now = Date.UTC(2026, 2, 1, 23); // night in Moscow
  db.exec('UPDATE reminders SET unanswered = 0');
  assert.equal(await run(), 0);

  now = Date.UTC(2026, 2, 2, 9);
  const refused = async () => ({ json: async () => ({ error: { error_code: 5, error_msg: 'bad key' } }) });
  await assert.rejects(sendReminders(db, { key: 'test', now, fetchImpl: refused }), /VK 5/);
  assert.equal(await run(), 1, 'a refused call used up nothing');
});
