// Reminders through VK. Only to players who asked, rarely, and never to someone who stopped answering.
const HOUR = 3600000;

export const TEXTS = [
  'Новая раздача дня готова. Она одна на всех: посмотрим, как справишься?',
  'Подарок дня ждёт тебя. Серия подарков растёт, если заходить подряд.',
  'Свежие задания уже на столе. Загляни на партию.'
];

/** After this many reminders without a visit we stop. */
export const GIVE_UP = 3;

export function due(db, now) {
  // Daytime in Moscow only.
  const hour = new Date(now + 3 * HOUR).getUTCHours();
  if (hour < 10 || hour >= 20) return [];
  return db
    .prepare("SELECT player, total FROM reminders WHERE enabled = 1 AND player LIKE 'vk:%' AND seen <= ? AND sent <= ? AND unanswered < ?")
    .all(now - 20 * HOUR, now - 44 * HOUR, GIVE_UP);
}

/**
 * @param {{key: string, method?: string, now?: number, fetchImpl?: typeof fetch}} options
 * key: the app's service key, from the environment only.
 * @returns {Promise<number>} how many players were addressed
 */
export async function sendReminders(db, { key, method = 'secure.sendNotification', now = Date.now(), fetchImpl = fetch }) {
  const rows = due(db, now);
  const mark = db.prepare('UPDATE reminders SET sent = ?, unanswered = unanswered + 1, total = total + 1 WHERE player = ?');
  let addressed = 0;
  // The same text never goes to a player twice in a row, as VK requires.
  for (let t = 0; t < TEXTS.length; t++) {
    const group = rows.filter((r) => r.total % TEXTS.length === t);
    for (let i = 0; i < group.length; i += 100) {
      const batch = group.slice(i, i + 100);
      const res = await fetchImpl(`https://api.vk.com/method/${method}`, {
        method: 'POST',
        body: new URLSearchParams({ user_ids: batch.map((r) => r.player.slice(3)).join(), message: TEXTS[t], access_token: key, v: '5.199' })
      });
      const body = await res.json();
      // A refused call (wrong key, app not published yet) must not use up anyone's reminders.
      if (body.error) throw new Error(`VK ${body.error.error_code}: ${body.error.error_msg}`);
      for (const r of batch) mark.run(now, r.player);
      addressed += batch.length;
    }
  }
  return addressed;
}
