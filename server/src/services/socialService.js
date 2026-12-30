/**
 * Турнир, прайды, подарки, гости. Без express и pg: хранилище приходит аргументом,
 * поэтому правила проверяются корневыми тестами без базы.
 */
import {
  weekId, weekStart, WEEK_MS, prideName, emblemIndex, PRIDE_LIMIT, clampScore, tournamentReward
} from '../utils/social.js';

const day = (now) => new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

const person = (row) => ({
  id: row.key,
  name: [row.firstName, row.lastName].filter(Boolean).join(' ') || 'Игрок',
  avatar: row.avatar || '',
  level: Number(row.level) || 1,
  score: Number(row.score) || 0
});

export function createSocialService(repo) {
  async function state(key, now = Date.now()) {
    const week = weekId(now);
    const [top, mine, prideId, prides, gifts, lastWeek, claimed] = await Promise.all([
      repo.topScores(week, 20),
      repo.rankOf(week, key),
      repo.prideOf(key),
      repo.topPrides(week, 20),
      repo.pendingGifts(key),
      repo.rankOf(week - 1, key),
      repo.hasClaim(week - 1, key)
    ]);

    let pride = null;
    if (prideId) {
      const info = await repo.pride(prideId);
      const [members, sent, rank] = await Promise.all([
        repo.members(prideId, week),
        repo.giftsSent(key, day(now)),
        repo.prideRank(week, prideId)
      ]);
      if (info) {
        pride = {
          id: info.id,
          name: info.name,
          emblem: info.emblem,
          rank,
          total: members.reduce((sum, m) => sum + (Number(m.score) || 0), 0),
          members: members
            .map((m) => ({ ...person(m), me: m.key === key, gifted: sent.includes(m.key) }))
            .sort((a, b) => b.score - a.score || b.level - a.level)
        };
      }
    }

    const reward = lastWeek ? tournamentReward(lastWeek.rank, lastWeek.score) : 0;
    return {
      week,
      endsAt: weekStart(week) + WEEK_MS,
      me: mine || { rank: 0, score: 0 },
      top: top.map((row, i) => ({ ...person(row), rank: i + 1, me: row.key === key })),
      pride,
      prides,
      gifts,
      lastWeek: reward > 0 && !claimed ? { rank: lastWeek.rank, reward } : null
    };
  }

  return {
    state,

    /** Клиент шлёт итог недели, а не прибавку: повтор запроса ничего не удваивает. */
    async submitScore(key, { week, score }, now = Date.now()) {
      if (Number(week) !== weekId(now)) return { ok: false, reason: 'old_week' };
      const value = clampScore(score, now);
      await repo.saveScore(weekId(now), key, value);
      return { ok: true, score: value };
    },

    async createPride(key, { first, second, emblem }, now = Date.now()) {
      const name = prideName(first, second);
      if (!name) return { ok: false, reason: 'bad_name' };
      if (await repo.prideOf(key)) return { ok: false, reason: 'already_in_pride' };
      const id = await repo.createPride({ name, emblem: emblemIndex(emblem), owner: key, createdAt: now });
      if (!id) return { ok: false, reason: 'name_taken' };
      await repo.addMember(id, key);
      return { ok: true, id };
    },

    async joinPride(key, { id }) {
      const pride = await repo.pride(Number(id));
      if (!pride) return { ok: false, reason: 'not_found' };
      if (await repo.prideOf(key)) return { ok: false, reason: 'already_in_pride' };
      if ((await repo.memberCount(pride.id)) >= PRIDE_LIMIT) return { ok: false, reason: 'full' };
      await repo.addMember(pride.id, key);
      return { ok: true, id: pride.id };
    },

    async leavePride(key) {
      const id = await repo.prideOf(key);
      if (!id) return { ok: false, reason: 'not_in_pride' };
      await repo.removeMember(key);
      if ((await repo.memberCount(id)) === 0) await repo.deletePride(id);
      return { ok: true };
    },

    /** Подарок — только соседу по прайду и раз в день каждому. */
    async sendGift(key, { to }, now = Date.now()) {
      const mine = await repo.prideOf(key);
      if (!mine || to === key || (await repo.prideOf(String(to))) !== mine) {
        return { ok: false, reason: 'not_allowed' };
      }
      const saved = await repo.addGift(key, String(to), day(now));
      return saved ? { ok: true } : { ok: false, reason: 'already_sent' };
    },

    async claimGifts(key) {
      return { ok: true, count: await repo.takeGifts(key) };
    },

    async claimReward(key, now = Date.now()) {
      const week = weekId(now) - 1;
      const row = await repo.rankOf(week, key);
      const reward = row ? tournamentReward(row.rank, row.score) : 0;
      if (!reward) return { ok: false, reason: 'nothing' };
      if (!(await repo.addClaim(week, key))) return { ok: false, reason: 'already_claimed' };
      return { ok: true, reward, rank: row.rank };
    },

    /** Поле соседа по прайду — только посмотреть. */
    async empire(key, targetKey) {
      const mine = await repo.prideOf(key);
      if (!mine || (await repo.prideOf(String(targetKey))) !== mine) return { ok: false, reason: 'not_allowed' };
      const user = await repo.empire(String(targetKey));
      return user ? { ok: true, empire: user } : { ok: false, reason: 'not_found' };
    }
  };
}

export default createSocialService;
