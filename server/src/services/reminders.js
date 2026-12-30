/**
 * Напоминания ВКонтакте: только разрешившим, не чаще раза в сутки и только днём по Москве.
 * После трёх без ответа замолкаем. Нужен сервисный ключ приложения в VK_SERVICE_KEY.
 */
import { weekId, weekStart, WEEK_MS, MIN_SCORE_FOR_REWARD } from '../utils/social.js';

const HOUR = 60 * 60 * 1000;

export const TEXTS = [
  'Котики накопили монеты, пока тебя не было. Забери их!',
  'Ежедневный подарок ждёт. Серия растёт, если заходить подряд.',
  'Новые билеты в косынку и дурака уже выданы. Сыграем?'
];
export const GIFT_TEXT = 'Тебе прислали подарок. Забери его во дворе.';
// По два варианта: VK не разрешает слать один и тот же текст дважды подряд.
export const OFFLINE_TEXTS = [
  'Казна полна: котики больше не копят. Забери монеты!',
  'Котики наработали полную казну и ждут тебя.'
];
export const PIGGY_TEXTS = [
  'Котокопилка полна: внутри 150 рубинов.',
  'Копилка набита доверху. Загляни за рубинами.'
];
export const cupText = (rank) => `Турнир котиков заканчивается сегодня. Ты на ${rank} месте — поднажми!`;

/** Повод написать: от самого личного к самому общему. Без повода — null. */
function reason(row, now) {
  if (row.gifts > 0) return GIFT_TEXT;
  const left = weekStart(weekId(now)) + WEEK_MS - now;
  if (left <= 24 * HOUR && row.rank && row.score >= MIN_SCORE_FOR_REWARD) return cupText(row.rank);
  // Копилка остаётся полной, пока её не купят: напоминаем не чаще раза в три дня.
  if (row.piggyFull && row.sentAt <= now - 68 * HOUR) return PIGGY_TEXTS[row.total % 2];
  const cap = (row.offlineHours || 8) * HOUR;
  // Один раз на отлучку: после напоминания казна та же, пока игрок не зашёл.
  if (row.seenAt <= now - cap && row.sentAt < row.seenAt) return OFFLINE_TEXTS[row.total % 2];
  return null;
}

export function due(rows, now) {
  const hour = new Date(now + 3 * HOUR).getUTCHours();
  if (hour < 10 || hour >= 20) return [];
  return rows.flatMap((row) => {
    if (row.unanswered >= 3 || row.seenAt > now - 6 * HOUR || row.sentAt > now - 20 * HOUR) return [];
    const message = reason(row, now);
    if (message) return [{ key: row.key, message }];
    if (row.seenAt > now - 20 * HOUR || row.sentAt > now - 44 * HOUR) return [];
    // VK не разрешает слать один и тот же текст дважды подряд.
    return [{ key: row.key, message: TEXTS[row.total % TEXTS.length] }];
  });
}

export async function sendReminders(repo, { key, now = Date.now(), fetchImpl = fetch }) {
  const rows = due(await repo.reminderRows(weekId(now)), now);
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
