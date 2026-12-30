import assert from 'node:assert';
import { createSocialService } from '../../server/src/services/socialService.js';
import * as server from '../../server/src/utils/social.js';
import { PRIDE_FIRST, PRIDE_SECOND, PRIDE_COLORS } from '../../src/config/social.js';
import { weekId } from '../../src/config/week.js';

function memoryRepo() {
  const scores = new Map();
  const prides = new Map();
  const members = new Map();
  const gifts = [];
  const claims = new Set();
  let nextId = 1;
  const ranked = (week) => [...scores.values()]
    .filter((s) => s.week === week)
    .sort((a, b) => b.score - a.score)
    .map((s, i) => ({ key: s.key, score: s.score, rank: i + 1 }));

  return {
    async saveScore(week, key, score) {
      const id = `${week}:${key}`;
      if (!scores.has(id) || scores.get(id).score < score) scores.set(id, { week, key, score });
    },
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

  const later = now + server.WEEK_MS;
  const reward = await service.claimReward('2', later);
  assert.strictEqual(reward.reward, 100);
  assert.strictEqual((await service.claimReward('2', later)).reason, 'already_claimed');

  await service.leavePride('1');
  await service.leavePride('2');
  assert.strictEqual((await service.joinPride('1', { id: made.id })).reason, 'not_found', 'Пустой прайд удаляется');

  console.log('  ✅ Турнир и прайды: очки, подарки и призы по правилам!');
}
