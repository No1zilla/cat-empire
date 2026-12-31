/**
 * Правила социальной части: неделя, имена прайдов, награды турнира.
 * Неделя и слова повторены в клиенте (src/config/week.js, src/config/social.js),
 * расхождение ловит tests/unit/social_server.test.js.
 */
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const FIRST_MONDAY_MSK = Date.UTC(1970, 0, 4, 21, 0, 0);

export const weekId = (now = Date.now()) => Math.floor((now - FIRST_MONDAY_MSK) / WEEK_MS);
export const weekStart = (id) => FIRST_MONDAY_MSK + id * WEEK_MS;

/** Название собирается из двух слов: свободный ввод имён потребовал бы модерации. */
export const PRIDE_FIRST = ['Пушистые', 'Золотые', 'Дикие', 'Царские', 'Ночные', 'Солнечные', 'Хитрые', 'Бравые', 'Лунные', 'Рыжие', 'Снежные', 'Звёздные'];
export const PRIDE_SECOND = ['Лапы', 'Хвосты', 'Усы', 'Когти', 'Уши', 'Львы', 'Тигры', 'Мурлыки', 'Короны', 'Бандиты', 'Рыси', 'Барсы'];
export const PRIDE_EMBLEMS = 6;
export const PRIDE_LIMIT = 30;

const index = (value, size) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 && n < size ? n : -1;
};

export function prideName(first, second) {
  const a = index(first, PRIDE_FIRST.length);
  const b = index(second, PRIDE_SECOND.length);
  return a < 0 || b < 0 ? '' : `${PRIDE_FIRST[a]} ${PRIDE_SECOND[b]}`;
}

export const emblemIndex = (value) => Math.max(0, index(value, PRIDE_EMBLEMS));

/** Очки присылает клиент, поэтому рост ограничен тем, что физически можно наиграть. */
export const MAX_POINTS_PER_SECOND = 3;
export const MAX_WEEK_SCORE = 200000;

export function clampScore(score, now = Date.now()) {
  const elapsed = Math.max(0, now - weekStart(weekId(now))) / 1000;
  const cap = Math.min(MAX_WEEK_SCORE, Math.floor(elapsed * MAX_POINTS_PER_SECOND) + 100);
  return Math.max(0, Math.min(cap, Math.floor(Number(score) || 0)));
}

/**
 * Между двумя отправками очки растут не быстрее игры, а простой копит запас не больше
 * десяти минут: иначе одна строка в консоли сразу даёт первое место.
 */
export const SCORE_WINDOW_MS = 10 * 60 * 1000;

export function scoreLimit(prev, now = Date.now()) {
  const since = Math.max(0, now - (prev ? prev.at : weekStart(weekId(now))));
  const grown = Math.floor(Math.min(since, SCORE_WINDOW_MS) / 1000 * MAX_POINTS_PER_SECOND);
  return (prev ? prev.score : 0) + grown + 100;
}

export const MIN_SCORE_FOR_REWARD = 20;

/** Чат прайда — только готовые фразы: свободный текст потребовал бы модерации. */
export const CHAT_PHRASES = ['Всем привет!', 'Кто в турнире?', 'Дарю подарок, ловите', 'Спасибо за подарок!', 'Давайте поднажмём', 'Отличная работа!', 'Я сегодня до ночи', 'Заходите в гости'];
export const CHAT_PAUSE_MS = 20 * 1000;
export const FRIEND_GIFTS_PER_DAY = 10;

export function tournamentReward(rank, score) {
  if (!rank || (Number(score) || 0) < MIN_SCORE_FOR_REWARD) return 0;
  if (rank === 1) return 100;
  if (rank <= 3) return 60;
  if (rank <= 10) return 30;
  if (rank <= 50) return 10;
  return 3;
}
