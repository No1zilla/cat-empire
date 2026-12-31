import assert from 'node:assert';
import * as client from '../../src/config/klondikeCup.js';
import * as server from '../../server/src/utils/klondikeCup.js';
import { weekId, weekStart, WEEK_MS } from '../../server/src/utils/social.js';
import { createKlondikeCupService } from '../../server/src/services/klondikeCupService.js';
import { createKlondikeCupRepo } from '../../server/src/services/klondikeCupRepo.js';
import { VaultService, mergeVaults } from '../../src/game/Vault.js';

function memoryRepo() {
  const scores = new Map();
  const claims = new Set();
  const ranked = (week) => [...scores.values()]
    .filter((s) => s.week === week)
    .sort((a, b) => b.score - a.score)
    .map((s, i) => ({ key: s.key, score: s.score, rank: i + 1 }));
  return {
    async row(week, key) { return scores.get(`${week}:${key}`) || null; },
    async save(week, key, score, paidAt) { scores.set(`${week}:${key}`, { week, key, score, paidAt }); },
    async top(week, limit) { return ranked(week).slice(0, limit); },
    async rankOf(week, key) { return ranked(week).find((r) => r.key === key) || null; },
    async hasClaim(week, key) { return claims.has(`${week}:${key}`); },
    async addClaim(week, key) {
      if (claims.has(`${week}:${key}`)) return false;
      claims.add(`${week}:${key}`);
      return true;
    }
  };
}

export async function runKlondikeCupTests() {
  console.log('🧪 Тестирование турнира косынки...');

  // Клиент и сервер не расходятся в числах.
  assert.strictEqual(client.winBonus(0).points, server.MAX_WIN_POINTS);
  assert.strictEqual(client.MIN_POINTS_FOR_REWARD, server.MIN_POINTS_FOR_REWARD);
  let from = 1;
  client.PRIZE_LADDER.forEach(([to, rubies]) => {
    for (let rank = from; rank <= to; rank++) assert.strictEqual(server.cupReward(rank, 1000), rubies, `приз за ${rank} место`);
    from = to + 1;
  });
  assert.strictEqual(server.cupReward(from, 1000), 0);
  assert.strictEqual(server.cupReward(1, server.MIN_POINTS_FOR_REWARD - 1), 0, 'За одну-две победы рубины не даём');

  // Чем быстрее, тем больше.
  assert.deepStrictEqual([1, 4, 7, 30].map((m) => client.winBonus(m * 60000).points), [200, 150, 120, 100]);
  assert.strictEqual(client.winBonus(3 * 60000).points, 150, 'Ровно три минуты — уже следующая ступень');
  assert.strictEqual(client.winBonus(Date.now()).points, client.WIN_POINTS, 'Расклад без времени раздачи — без надбавки');

  // Счёт растёт не быстрее настоящих побед.
  const now = Date.UTC(2026, 11, 30, 12);
  const week = weekId(now);
  let row = server.acceptScore(null, 1e9, now);
  assert.strictEqual(row.score, 1000, 'Одним запросом первое место не взять');
  for (let i = 1; i <= 600; i++) row = server.acceptScore(row, 1e9, now + i * 100);
  assert.strictEqual(row.score, 1200, 'Шестьсот запросов за минуту дают то же, что одна победа');

  let honest = null;
  for (let i = 1; i <= 40; i++) honest = server.acceptScore(honest, i * 200, now + i * 60000);
  assert.strictEqual(honest.score, 8000, 'Победа в минуту засчитывается целиком');
  const idle = server.acceptScore(honest, 1e9, now + WEEK_MS / 4);
  assert.strictEqual(idle.score - honest.score, 1000, 'Простой копит не больше пяти минут');
  assert.strictEqual(server.acceptScore(idle, 0, now + WEEK_MS / 4).score, idle.score, 'Счёт не убывает');
  assert.strictEqual(server.acceptScore(null, 200, weekStart(week) + 1000).score, 200, 'Победа сразу после начала недели не теряется');
  assert.strictEqual(server.acceptScore({ score: server.MAX_CUP_SCORE, paidAt: 0 }, 1e9, now).score, server.MAX_CUP_SCORE);

  const service = createKlondikeCupService(memoryRepo());
  assert.strictEqual((await service.submitScore('1', { week: week - 1, score: 500 }, now)).reason, 'old_week');
  await service.submitScore('1', { week, score: 400 }, now);
  await service.submitScore('2', { week, score: 900 }, now);
  assert.strictEqual((await service.submitScore('1', { week, score: 400 }, now)).score, 400, 'Повтор ничего не удваивает');
  const state = await service.state('1', now);
  assert.deepStrictEqual(state.top.map((p) => [p.score, p.me]), [[900, false], [400, true]]);
  assert.strictEqual(state.me.rank, 2);
  assert.strictEqual(state.lastWeek, null);
  assert.strictEqual((await service.claim('1', now)).reason, 'nothing', 'За идущую неделю приза ещё нет');

  const later = now + WEEK_MS;
  assert.deepStrictEqual((await service.state('1', later)).lastWeek, { rank: 2, reward: 30 });
  assert.strictEqual((await service.claim('1', later)).reward, 30);
  assert.strictEqual((await service.claim('1', later)).reason, 'already_claimed');
  assert.strictEqual((await service.state('1', later)).lastWeek, null);
  assert.strictEqual((await service.claim('1', later + WEEK_MS)).reason, 'nothing', 'Старый приз сгорает');

  // Ни один запрос турнира косынки не трогает таблицы турнира слияний.
  const queries = [];
  const repo = createKlondikeCupRepo({ query: async (text) => { queries.push(text); return { rows: [], rowCount: 1 }; } });
  await repo.row(week, '1');
  await repo.save(week, '1', 1, now);
  await repo.top(week, 20);
  await repo.rankOf(week, '1');
  await repo.hasClaim(week, '1');
  await repo.addClaim(week, '1');
  queries.forEach((text) => {
    assert.match(text, /klondike_(scores|claims)/);
    assert.doesNotMatch(text, /weekly_scores|tournament_claims/);
  });

  // Очки в сохранении: своя неделя, свой счётчик.
  const vault = new VaultService({ platform: {} });
  vault.addKlondikeScore(200, now);
  vault.addKlondikeScore(150, now);
  assert.strictEqual(vault.klondikeScore(now).score, 350);
  assert.strictEqual(vault.weekScore(now).score, 0, 'Косынка не даёт очков турниру слияний');
  vault.addWeekScore(5, now);
  assert.strictEqual(vault.klondikeScore(now).score, 350, 'Слияния не дают очков косынке');
  assert.strictEqual(vault.klondikeScore(later).score, 0, 'Новая неделя — с нуля');
  const merged = mergeVaults({ klondike: { id: week, score: 100 } }, { klondike: { id: week, score: 300 } });
  assert.deepStrictEqual(merged.klondike, { id: week, score: 300 });
  assert.strictEqual(mergeVaults({ klondike: { id: week + 1, score: 10 } }, { klondike: { id: week, score: 300 } }).klondike.score, 10);
  assert.deepStrictEqual(mergeVaults({}, {}).klondike, { id: 0, score: 0 }, 'Старое сохранение без турнира читается');

  console.log('  ✅ Турнир косынки: очки, защита от накрутки и призы по правилам!');
}
