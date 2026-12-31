/** Хранилище турнира косынки в Postgres. */
const RANKED = `
  SELECT s.user_key AS key, s.score,
         ROW_NUMBER() OVER (ORDER BY s.score DESC, s.updated_at ASC)::int AS rank
  FROM klondike_scores s WHERE s.week = $1`;

export function createKlondikeCupRepo(pool) {
  const q = (text, values) => pool.query(text, values);
  const one = async (text, values) => (await q(text, values)).rows[0] || null;

  return {
    async row(week, key) {
      const row = await one('SELECT score, paid_at FROM klondike_scores WHERE week = $1 AND user_key = $2', [week, key]);
      return row ? { score: row.score, paidAt: Number(row.paid_at) } : null;
    },
    async save(week, key, score, paidAt) {
      await q(
        `INSERT INTO klondike_scores (week, user_key, score, paid_at) VALUES ($1, $2, $3, $4)
         ON CONFLICT (week, user_key) DO UPDATE
         SET score = EXCLUDED.score, paid_at = EXCLUDED.paid_at, updated_at = NOW()
         WHERE klondike_scores.score < EXCLUDED.score`,
        [week, key, score, Math.round(paidAt)]
      );
    },
    async top(week, limit) {
      const { rows } = await q(
        `SELECT r.key, r.score, u.first_name AS "firstName", u.last_name AS "lastName", u.avatar
         FROM (${RANKED}) r LEFT JOIN users u ON u.vk_id = r.key ORDER BY r.rank LIMIT $2`,
        [week, limit]
      );
      return rows;
    },
    async rankOf(week, key) {
      return one(`SELECT rank, score FROM (${RANKED}) r WHERE key = $2`, [week, key]);
    },
    async hasClaim(week, key) {
      return Boolean(await one('SELECT 1 AS x FROM klondike_claims WHERE week = $1 AND user_key = $2', [week, key]));
    },
    async addClaim(week, key) {
      const { rowCount } = await q(
        'INSERT INTO klondike_claims (week, user_key) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [week, key]
      );
      return rowCount > 0;
    }
  };
}

export default createKlondikeCupRepo;
