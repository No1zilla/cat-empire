/** Хранилище социальной части в Postgres. */
const SCORED = `
  SELECT s.user_key AS key, s.score,
         ROW_NUMBER() OVER (ORDER BY s.score DESC, s.updated_at ASC)::int AS rank
  FROM weekly_scores s WHERE s.week = $1`;

const PERSON = `u.first_name AS "firstName", u.last_name AS "lastName", u.avatar, u.max_cat_level AS level`;

export function createSocialRepo(pool) {
  const q = (text, values) => pool.query(text, values);
  const one = async (text, values) => (await q(text, values)).rows[0] || null;

  return {
    async saveScore(week, key, score) {
      await q(
        `INSERT INTO weekly_scores (week, user_key, score) VALUES ($1, $2, $3)
         ON CONFLICT (week, user_key) DO UPDATE
         SET score = EXCLUDED.score, updated_at = NOW()
         WHERE weekly_scores.score < EXCLUDED.score`,
        [week, key, score]
      );
    },
    async scoreRow(week, key) {
      const row = await one('SELECT score, updated_at FROM weekly_scores WHERE week = $1 AND user_key = $2', [week, key]);
      return row ? { score: row.score, at: new Date(row.updated_at).getTime() } : null;
    },
    async topScores(week, limit) {
      const { rows } = await q(
        `SELECT r.key, r.score, ${PERSON} FROM (${SCORED}) r
         LEFT JOIN users u ON u.vk_id = r.key ORDER BY r.rank LIMIT $2`,
        [week, limit]
      );
      return rows;
    },
    async rankOf(week, key) {
      return one(`SELECT rank, score FROM (${SCORED}) r WHERE key = $2`, [week, key]);
    },
    async prideOf(key) {
      const row = await one('SELECT pride_id FROM pride_members WHERE user_key = $1', [key]);
      return row ? row.pride_id : null;
    },
    async pride(id) {
      if (!Number.isInteger(id)) return null;
      return one('SELECT id, name, emblem, owner_key AS owner FROM prides WHERE id = $1', [id]);
    },
    async createPride({ name, emblem, owner }) {
      const row = await one(
        `INSERT INTO prides (name, emblem, owner_key) VALUES ($1, $2, $3)
         ON CONFLICT (name) DO NOTHING RETURNING id`,
        [name, emblem, owner]
      );
      return row ? row.id : null;
    },
    async addMember(prideId, key) {
      await q(
        'INSERT INTO pride_members (user_key, pride_id) VALUES ($1, $2) ON CONFLICT (user_key) DO NOTHING',
        [key, prideId]
      );
    },
    async removeMember(key) {
      await q('DELETE FROM pride_members WHERE user_key = $1', [key]);
    },
    async memberCount(prideId) {
      const row = await one('SELECT COUNT(*)::int AS n FROM pride_members WHERE pride_id = $1', [prideId]);
      return row ? row.n : 0;
    },
    async deletePride(id) {
      await q('DELETE FROM prides WHERE id = $1', [id]);
    },
    async members(prideId, week) {
      const { rows } = await q(
        `SELECT m.user_key AS key, COALESCE(s.score, 0) AS score, ${PERSON}
         FROM pride_members m
         LEFT JOIN users u ON u.vk_id = m.user_key
         LEFT JOIN weekly_scores s ON s.user_key = m.user_key AND s.week = $2
         WHERE m.pride_id = $1`,
        [prideId, week]
      );
      return rows;
    },
    async topPrides(week, limit) {
      const { rows } = await q(
        `SELECT p.id, p.name, p.emblem, COUNT(m.user_key)::int AS members,
                COALESCE(SUM(s.score), 0)::int AS total
         FROM prides p
         JOIN pride_members m ON m.pride_id = p.id
         LEFT JOIN weekly_scores s ON s.user_key = m.user_key AND s.week = $1
         GROUP BY p.id ORDER BY total DESC, members DESC, p.id LIMIT $2`,
        [week, limit]
      );
      return rows;
    },
    async prideRank(week, prideId) {
      const row = await one(
        `SELECT rank FROM (
           SELECT m.pride_id, RANK() OVER (ORDER BY COALESCE(SUM(s.score), 0) DESC)::int AS rank
           FROM pride_members m
           LEFT JOIN weekly_scores s ON s.user_key = m.user_key AND s.week = $1
           GROUP BY m.pride_id
         ) r WHERE pride_id = $2`,
        [week, prideId]
      );
      return row ? row.rank : 0;
    },
    async addGift(from, to, day) {
      const { rowCount } = await q(
        'INSERT INTO pride_gifts (from_key, to_key, day) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [from, to, day]
      );
      return rowCount > 0;
    },
    async giftsSent(from, day) {
      const { rows } = await q('SELECT to_key FROM pride_gifts WHERE from_key = $1 AND day = $2', [from, day]);
      return rows.map((r) => r.to_key);
    },
    async pendingGifts(key) {
      const row = await one('SELECT COUNT(*)::int AS n FROM pride_gifts WHERE to_key = $1 AND NOT claimed', [key]);
      return row ? row.n : 0;
    },
    async takeGifts(key) {
      const { rowCount } = await q('UPDATE pride_gifts SET claimed = TRUE WHERE to_key = $1 AND NOT claimed', [key]);
      return rowCount;
    },
    async addMessage(prideId, key, phrase, now) {
      await q('INSERT INTO pride_messages (pride_id, user_key, phrase, created_at) VALUES ($1, $2, $3, $4)', [prideId, key, phrase, now]);
    },
    async messages(prideId, limit) {
      const { rows } = await q(
        `SELECT m.user_key AS key, m.phrase, u.first_name AS "firstName"
         FROM pride_messages m LEFT JOIN users u ON u.vk_id = m.user_key
         WHERE m.pride_id = $1 ORDER BY m.id DESC LIMIT $2`,
        [prideId, limit]
      );
      return rows.reverse();
    },
    async lastMessageAt(key) {
      const row = await one('SELECT MAX(created_at) AS at FROM pride_messages WHERE user_key = $1', [key]);
      return row && row.at ? Number(row.at) : 0;
    },
    async setReminder(key, enabled, now, { piggyFull, offlineHours }) {
      await q(
        `INSERT INTO reminders (user_key, enabled, seen_at, piggy_full, offline_hours) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_key) DO UPDATE
         SET enabled = $2, seen_at = $3, piggy_full = $4, offline_hours = $5, unanswered = 0`,
        [key, enabled, now, piggyFull, offlineHours]
      );
    },
    async reminderRows(week) {
      const { rows } = await q(
        `SELECT r.user_key AS key, r.seen_at AS "seenAt", r.sent_at AS "sentAt", r.unanswered, r.total,
                r.piggy_full AS "piggyFull", r.offline_hours AS "offlineHours", t.rank, t.score,
                (SELECT COUNT(*) FROM pride_gifts g WHERE g.to_key = r.user_key AND NOT g.claimed)::int AS gifts
         FROM reminders r LEFT JOIN (${SCORED}) t ON t.key = r.user_key
         WHERE r.enabled AND r.unanswered < 3 AND r.user_key NOT LIKE '%:%'`,
        [week]
      );
      return rows.map((r) => ({ ...r, seenAt: Number(r.seenAt), sentAt: Number(r.sentAt) }));
    },
    async markReminded(keys, now) {
      await q('UPDATE reminders SET sent_at = $2, unanswered = unanswered + 1, total = total + 1 WHERE user_key = ANY($1)', [keys, now]);
    },
    async hasClaim(week, key) {
      return Boolean(await one('SELECT 1 AS x FROM tournament_claims WHERE week = $1 AND user_key = $2', [week, key]));
    },
    async addClaim(week, key) {
      const { rowCount } = await q(
        'INSERT INTO tournament_claims (week, user_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [week, key]
      );
      return rowCount > 0;
    },
    async empire(key) {
      const row = await one(
        `SELECT first_name AS "firstName", last_name AS "lastName", max_cat_level AS level, grid_state AS grid
         FROM users WHERE vk_id = $1`,
        [key]
      );
      if (!row) return null;
      let grid = [];
      try { grid = JSON.parse(row.grid || '[]'); } catch (e) {}
      return { name: [row.firstName, row.lastName].filter(Boolean).join(' ') || 'Игрок', level: row.level, grid };
    }
  };
}

export default createSocialRepo;
