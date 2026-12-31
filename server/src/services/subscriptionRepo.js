/** Хранение подписок VK. Без базы бросает: «не знаем» нельзя выдать за «подписки нет». */

/**
 * Порядок уведомлений не гарантирован. Отменённую подписку ничто не оживляет (новая придёт
 * с новым номером), а chargeable бывает только первым — повтор не должен стирать отмену.
 */
export const SAVE_SQL = `
  INSERT INTO vk_subscriptions
    (subscription_id, test, user_key, item_id, status, pending_cancel, next_bill_time, price, cancel_reason)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
  ON CONFLICT (subscription_id, test) DO UPDATE SET
    status = EXCLUDED.status,
    pending_cancel = EXCLUDED.pending_cancel,
    next_bill_time = GREATEST(vk_subscriptions.next_bill_time, EXCLUDED.next_bill_time),
    cancel_reason = EXCLUDED.cancel_reason,
    updated_at = NOW()
  WHERE vk_subscriptions.status <> 'cancelled' AND EXCLUDED.status <> 'chargeable'`;

export function createSubscriptionRepo(pool) {
  const query = (sql, values) => {
    if (!pool || !process.env.DATABASE_URL) throw new Error('no_db');
    return pool.query(sql, values);
  };
  return {
    async save(r) {
      await query(SAVE_SQL, [
        r.subscriptionId, r.test, r.userKey, r.itemId, r.status,
        r.pendingCancel, r.nextBillTime, r.price, r.cancelReason
      ]);
    },
    async listByUser(userKey) {
      const res = await query(
        `SELECT subscription_id, status, pending_cancel, next_bill_time
         FROM vk_subscriptions WHERE user_key = $1`,
        [userKey]
      );
      return res.rows.map((row) => ({
        subscriptionId: String(row.subscription_id),
        status: row.status,
        pendingCancel: row.pending_cancel,
        nextBillTime: Number(row.next_bill_time)
      }));
    }
  };
}
