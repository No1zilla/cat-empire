import assert from 'node:assert';
import { createSocialService } from '../../server/src/services/socialService.js';
import * as server from '../../server/src/utils/social.js';
import { due, sendReminders, GIFT_TEXT, TEXTS, OFFLINE_TEXTS, PIGGY_TEXTS, cupText } from '../../server/src/services/reminders.js';
import { missionIds, reportMissions } from '../../server/src/services/missions.js';
import { earnedByProgress } from '../../src/game/missions.js';
import { PRIDE_FIRST, PRIDE_SECOND, PRIDE_COLORS, CHAT_PHRASES } from '../../src/config/social.js';
import { weekId } from '../../src/config/week.js';

function memoryRepo() {
  const scores = new Map();
  const prides = new Map();
  const members = new Map();
  const gifts = [];
  const messages = [];
  const claims = new Set();
  let nextId = 1;
  const ranked = (week) => [...scores.values()]
    .filter((s) => s.week === week)
    .sort((a, b) => b.score - a.score)
    .map((s, i) => ({ key: s.key, score: s.score, rank: i + 1 }));

  return {
    async saveScore(week, key, score, at) {
      const id = `${week}:${key}`;
      if (!scores.has(id) || scores.get(id).score < score) scores.set(id, { week, key, score, at });
    },
    async scoreRow(week, key) { return scores.get(`${week}:${key}`) || null; },
    async topScores(week, limit) { return ranked(week).slice(0, limit); },
    async rankOf(week, key) { return ranked(week).find((r) => r.key === key) || null; },
    async prideOf(key) { return members.get(key) || null; },
    async pride(id) { return prides.get(id) || null; },
    async createPride({ name, emblem, owner }) {
      if ([...prides.values()].some((p) => p.name === name)) return null;
      const id = nextId++;
      prides.set(id, { id, name, emblem, owner });
      return id;
    },
    async addMember(id, key) { members.set(key, id); },
    async removeMember(key) { members.delete(key); },
    async memberCount(id) { return [...members.values()].filter((v) => v === id).length; },
    async deletePride(id) { prides.delete(id); },
    async members(id, week) {
      return [...members].filter(([, p]) => p === id)
        .map(([key]) => ({ key, score: (scores.get(`${week}:${key}`) || {}).score || 0 }));
    },
    async topPrides() { return [...prides.values()].map((p) => ({ ...p, members: 1, total: 0 })); },
    async prideRank() { return 1; },
    async addGift(from, to, day) {
      if (gifts.some((g) => g.from === from && g.to === to && g.day === day)) return false;
      gifts.push({ from, to, day, claimed: false });
      return true;
    },
    async giftsSent(from, day) { return gifts.filter((g) => g.from === from && g.day === day).map((g) => g.to); },
    async pendingGifts(key) { return gifts.filter((g) => g.to === key && !g.claimed).length; },
    async takeGifts(key) {
      const mine = gifts.filter((g) => g.to === key && !g.claimed);
      mine.forEach((g) => { g.claimed = true; });
      return mine.length;
    },
    async addMessage(prideId, key, phrase, at) { messages.push({ prideId, key, phrase, at }); },
    async messages(prideId) { return messages.filter((m) => m.prideId === prideId); },
    async lastMessageAt(key) { return Math.max(0, ...messages.filter((m) => m.key === key).map((m) => m.at)); },
    async setReminder() {},
    async hasClaim(week, key) { return claims.has(`${week}:${key}`); },
    async addClaim(week, key) {
      const id = `${week}:${key}`;
      if (claims.has(id)) return false;
      claims.add(id);
      return true;
    },
    async empire() { return { name: 'Сосед', level: 3, grid: [] }; }
  };
}

export async function runSocialServerTests() {
  console.log('🧪 Тестирование турнира и прайдов...');

  assert.deepStrictEqual(PRIDE_FIRST, server.PRIDE_FIRST, 'Слова клиента и сервера совпадают');
  assert.deepStrictEqual(PRIDE_SECOND, server.PRIDE_SECOND);
  assert.strictEqual(PRIDE_COLORS.length, server.PRIDE_EMBLEMS);
  const now = Date.UTC(2026, 11, 30, 12);
  assert.strictEqual(weekId(now), server.weekId(now), 'Неделя считается одинаково');

  const service = createSocialService(memoryRepo());

  assert.strictEqual((await service.submitScore('1', { week: weekId(now) - 1, score: 50 }, now)).ok, false);
  await service.submitScore('1', { week: weekId(now), score: 40 }, now);
  await service.submitScore('2', { week: weekId(now), score: 90 }, now);
  await service.submitScore('1', { week: weekId(now), score: 40 }, now);
  const state = await service.state('1', now);
  assert.deepStrictEqual(state.top.map((p) => [p.id, p.score]), [['2', 90], ['1', 40]]);
  assert.strictEqual(state.me.rank, 2);
  assert.strictEqual(server.clampScore(1e9, server.weekStart(server.weekId(now)) + 10_000), 130, 'Рост очков ограничен');

  const fresh = createSocialService(memoryRepo());
  const cheat = await fresh.submitScore('9', { week: weekId(now), score: 200000 }, now);
  assert.strictEqual(cheat.score, 1900, 'Первое же место строкой из консоли не взять');
  assert.strictEqual((await fresh.submitScore('9', { week: weekId(now), score: 200000 }, now + 30000)).score, 2090);

  const made = await service.createPride('1', { first: 0, second: 0, emblem: 2 }, now);
  assert.strictEqual(made.ok, true);
  assert.strictEqual((await service.createPride('1', { first: 1, second: 1 }, now)).reason, 'already_in_pride');
  assert.strictEqual((await service.createPride('2', { first: 0, second: 0 }, now)).reason, 'name_taken');
  assert.strictEqual((await service.createPride('2', { first: 99, second: 0 }, now)).reason, 'bad_name');

  assert.strictEqual((await service.sendGift('1', { to: '2' }, now)).reason, 'not_allowed', 'Чужому подарок нельзя');
  assert.strictEqual((await service.empire('2', '1')).reason, 'not_allowed');
  assert.strictEqual((await service.joinPride('2', { id: made.id })).ok, true);
  assert.strictEqual((await service.sendGift('1', { to: '2' }, now)).ok, true);
  assert.strictEqual((await service.sendGift('1', { to: '2' }, now)).reason, 'already_sent');
  assert.strictEqual((await service.claimGifts('2')).count, 1);
  assert.strictEqual((await service.claimGifts('2')).count, 0);
  assert.strictEqual((await service.empire('2', '1')).ok, true);

  assert.deepStrictEqual(CHAT_PHRASES, server.CHAT_PHRASES, 'Фразы чата совпадают');
  assert.strictEqual((await service.say('1', { phrase: 1 }, now)).ok, true);
  assert.strictEqual((await service.say('1', { phrase: 2 }, now + 1000)).reason, 'too_fast');
  assert.strictEqual((await service.say('1', { phrase: 'привет' }, now)).reason, 'bad_phrase', 'Свободный текст не принимаем');
  assert.strictEqual((await service.state('2', now)).pride.chat[0].phrase, 1);
  assert.strictEqual((await service.say('9', { phrase: 0 }, now)).reason, 'not_in_pride');

  const friends = Array.from({ length: 30 }, (_, i) => String(100 + i));
  assert.strictEqual((await service.sendFriendGifts('7', { to: [...friends, '7', 'x'] }, now)).count, 10, 'Не больше десяти в день');
  assert.strictEqual((await service.sendFriendGifts('7', { to: friends }, now)).reason, 'already_sent');

  const noon = Date.UTC(2026, 11, 30, 9);
  const row = (extra) => ({ key: '1', seenAt: noon - 30 * 3600000, sentAt: 0, unanswered: 0, total: 0, gifts: 0, ...extra });
  assert.strictEqual(due([row()], noon).length, 1);
  assert.strictEqual(due([row()], noon + 12 * 3600000).length, 0, 'Ночью молчим');
  assert.strictEqual(due([row({ unanswered: 3 })], noon).length, 0);
  assert.strictEqual(due([row({ seenAt: noon - 3600000 })], noon).length, 0);
  assert.strictEqual(due([row({ sentAt: noon - 30 * 3600000 })], noon).length, 0, 'Обычное — раз в двое суток');
  assert.strictEqual(due([row({ sentAt: noon - 30 * 3600000, gifts: 1 })], noon)[0].message, GIFT_TEXT);
  // Поводы: казна полна, копилка, конец турнира.
  assert.strictEqual(due([row()], noon)[0].message, OFFLINE_TEXTS[0]);
  assert.strictEqual(due([row({ offlineHours: 24, seenAt: noon - 22 * 3600000 })], noon)[0].message, TEXTS[0], 'У «Ночного дозора» казна копит сутки');
  assert.strictEqual(due([row({ sentAt: noon - 25 * 3600000 })], noon).length, 0, 'Об одной отлучке — один раз');
  assert.strictEqual(due([row({ piggyFull: true })], noon)[0].message, PIGGY_TEXTS[0]);
  const sunday = server.weekStart(server.weekId(noon)) + server.WEEK_MS - 12 * 3600000;
  const late = row({ seenAt: sunday - 7 * 3600000, rank: 4, score: 50 });
  assert.strictEqual(due([late], sunday)[0].message, cupText(4));

  // Миссии: только заведённые номера, повтор от VK — тоже успех, Telegram не трогаем.
  const ids = missionIds('cat4:4, first_merge:3,bad:1,cat7:x');
  assert.deepStrictEqual(ids, { cat4: 4, first_merge: 3 });
  const answers = [{ response: 1 }, { error: { error_code: 1251 } }];
  const vk = async () => ({ json: async () => answers.shift() });
  assert.deepStrictEqual((await reportMissions('1', ['first_merge', 'cat4', 'cat7', '__proto__'], { serviceKey: 'k', ids, fetchImpl: vk })).done, ['first_merge', 'cat4']);
  assert.deepStrictEqual((await reportMissions('tg:1', ['cat4'], { serviceKey: 'k', ids, fetchImpl: vk })).done, []);
  assert.deepStrictEqual(earnedByProgress({ maxLevel: 7, merges: 120 }), ['first_merge', 'merges100', 'cat4', 'cat7']);

  const marked = [];
  const repo = { reminderRows: async () => [row(), row({ key: '2' })], markReminded: async (keys) => marked.push(...keys) };
  const ok = async () => ({ json: async () => ({ response: [] }) });
  assert.strictEqual(await sendReminders(repo, { key: 'k', now: noon, fetchImpl: ok }), 2);
  assert.deepStrictEqual(marked, ['1', '2']);
  const refused = async () => ({ json: async () => ({ error: { error_code: 15, error_msg: 'no' } }) });
  await assert.rejects(sendReminders(repo, { key: 'k', now: noon, fetchImpl: refused }));
  assert.strictEqual(marked.length, 2, 'Отказ VK не тратит напоминания');

  const later = now + server.WEEK_MS;
  const reward = await service.claimReward('2', later);
  assert.strictEqual(reward.reward, 100);
  assert.strictEqual((await service.claimReward('2', later)).reason, 'already_claimed');

  await service.leavePride('1');
  await service.leavePride('2');
  assert.strictEqual((await service.joinPride('1', { id: made.id })).reason, 'not_found', 'Пустой прайд удаляется');

  console.log('  ✅ Турнир и прайды: очки, подарки и призы по правилам!');
}
