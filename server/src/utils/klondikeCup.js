/**
 * Правила турнира косынки. Числа повторены в клиенте (src/config/klondikeCup.js),
 * расхождение ловит tests/unit/klondikeCup.test.js.
 */
import { weekId, weekStart } from './social.js';

export const MAX_WIN_POINTS = 200;
export const MIN_WIN_MS = 60 * 1000;
/** Столько времени копится запас, если очки долго не доходили (не было связи). */
export const BANK_MS = 5 * 60 * 1000;
export const MAX_CUP_SCORE = 60000;
export const MIN_POINTS_FOR_REWARD = 300;

export function cupReward(rank, score) {
  if (!rank || (Number(score) || 0) < MIN_POINTS_FOR_REWARD) return 0;
  if (rank === 1) return 50;
  if (rank <= 3) return 30;
  if (rank <= 10) return 15;
  if (rank <= 20) return 5;
  return 0;
}

/**
 * Очки присылает клиент, поэтому сервер «продаёт» их за прошедшее время: лучшая победа
 * стоит минуту. paidAt — до какого момента время уже потрачено, так что частые
 * запросы ничего не добавляют, а простой копит не больше BANK_MS.
 * @param {{score: number, paidAt: number} | null} prev
 */
export function acceptScore(prev, score, now = Date.now()) {
  const had = prev ? prev.score : 0;
  const from = Math.max(prev ? prev.paidAt : weekStart(weekId(now)) - MIN_WIN_MS, now - BANK_MS);
  const room = Math.floor(Math.max(0, now - from) * MAX_WIN_POINTS / MIN_WIN_MS);
  const value = Math.max(had, Math.min(Math.floor(Number(score) || 0), had + room, MAX_CUP_SCORE));
  return { score: value, paidAt: from + (value - had) * MIN_WIN_MS / MAX_WIN_POINTS };
}
