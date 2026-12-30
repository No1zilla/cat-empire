/**
 * Напоминания ВКонтакте: только разрешившим, не чаще раза в сутки и только днём по Москве.
 * После трёх без ответа замолкаем. Нужен сервисный ключ приложения в VK_SERVICE_KEY.
 */
const HOUR = 60 * 60 * 1000;

export const TEXTS = [
  'Котики накопили монеты, пока тебя не было. Забери их!',
  'Ежедневный подарок ждёт. Серия растёт, если заходить подряд.',
  'Новые билеты в косынку и дурака уже выданы. Сыграем?'
];
export const GIFT_TEXT = 'Тебе прислали подарок. Забери его во дворе.';

export function due(rows, now) {
  const hour = new Date(now + 3 * HOUR).getUTCHours();
  if (hour < 10 || hour >= 20) return [];
  return rows.flatMap((row) => {
    if (row.unanswered >= 3 || row.seenAt > now - 6 * HOUR || row.sentAt > now - 20 * HOUR) return [];
    if (row.gifts > 0) return [{ key: row.key, message: GIFT_TEXT }];
    if (row.seenAt > now - 20 * HOUR || row.sentAt > now - 44 * HOUR) return [];
    // VK не разрешает слать один и тот же текст дважды подряд.
    return [{ key: row.key, message: TEXTS[row.total % TEXTS.length] }];
  });
}

export async function sendReminders(repo, { key, now = Date.now(), fetchImpl = fetch }) {
  const rows = due(await repo.reminderRows(), now);
  let addressed = 0;
  for (const message of new Set(rows.map((r) => r.message))) {
    const ids = rows.filter((r) => r.message === message).map((r) => r.key);
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      const res = await fetchImpl('https://api.vk.com/method/secure.sendNotification', {
        method: 'POST',
        body: new URLSearchParams({ user_ids: batch.join(), message, access_token: key, v: '5.199' })
      });
      const body = await res.json();
      // Отказ (не тот ключ, приложение не в каталоге) не должен тратить чужие напоминания.
      if (body.error) throw new Error(`VK ${body.error.error_code}: ${body.error.error_msg}`);
      await repo.markReminded(batch, now);
      addressed += batch.length;
    }
  }
  return addressed;
}
