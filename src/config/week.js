/** Неделя турнира: с понедельника 00:00 по Москве. Одинаково считают клиент и сервер. */
export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const FIRST_MONDAY_MSK = Date.UTC(1970, 0, 4, 21, 0, 0);

export function weekId(now = Date.now()) {
  return Math.floor((now - FIRST_MONDAY_MSK) / WEEK_MS);
}

export function weekStart(id) {
  return FIRST_MONDAY_MSK + id * WEEK_MS;
}

export function weekEndsIn(now = Date.now()) {
  return weekStart(weekId(now) + 1) - now;
}
