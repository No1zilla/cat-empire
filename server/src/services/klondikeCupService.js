/** Турнир косынки. Свои таблицы: с турниром слияний очки и призы не пересекаются. */
import { weekId, weekStart, WEEK_MS } from '../utils/social.js';
import { acceptScore, cupReward } from '../utils/klondikeCup.js';

export function createKlondikeCupService(repo) {
  return {
    async state(key, now = Date.now()) {
      const week = weekId(now);
      const [top, mine, lastWeek, claimed] = await Promise.all([
        repo.top(week, 20),
        repo.rankOf(week, key),
        repo.rankOf(week - 1, key),
        repo.hasClaim(week - 1, key)
      ]);
      const reward = lastWeek ? cupReward(lastWeek.rank, lastWeek.score) : 0;
      return {
        week,
        endsAt: weekStart(week) + WEEK_MS,
        me: mine || { rank: 0, score: 0 },
        top: top.map((row, i) => ({
          rank: i + 1,
          me: row.key === key,
          name: [row.firstName, row.lastName].filter(Boolean).join(' ') || 'Игрок',
          avatar: row.avatar || '',
          score: Number(row.score) || 0
        })),
        lastWeek: reward > 0 && !claimed ? { rank: lastWeek.rank, reward } : null
      };
    },

    /** Клиент шлёт итог недели, а не прибавку: повтор запроса ничего не удваивает. */
    async submitScore(key, { week, score }, now = Date.now()) {
      if (Number(week) !== weekId(now)) return { ok: false, reason: 'old_week' };
      const prev = await repo.row(weekId(now), key);
      const next = acceptScore(prev, score, now);
      if (next.score > (prev ? prev.score : 0)) await repo.save(weekId(now), key, next.score, next.paidAt);
      return { ok: true, score: next.score };
    },

    async claim(key, now = Date.now()) {
      const week = weekId(now) - 1;
      const row = await repo.rankOf(week, key);
      const reward = row ? cupReward(row.rank, row.score) : 0;
      if (!reward) return { ok: false, reason: 'nothing' };
      if (!(await repo.addClaim(week, key))) return { ok: false, reason: 'already_claimed' };
      return { ok: true, reward, rank: row.rank };
    }
  };
}

export default createKlondikeCupService;
