/**
 * Связь косынки с турниром. Игре нужен один вызов — cupWin при победе:
 * любой другой экран косынки подключается к турниру им же.
 */
import { vault } from './Vault.js';
import { socialApi } from '../api/social.js';
import { winBonus } from '../config/klondikeCup.js';

/** Отправить итог недели. Повторный вызов безопасен: сервер хранит итог, а не прибавки. */
export function sendCupScore() {
  const week = vault.klondikeScore();
  return week.score > 0 ? socialApi.cupScore(week.id, week.score) : Promise.resolve(null);
}

/**
 * Расклад собран: записать очки и отправить их, не заставляя игрока ждать.
 * @param {number} [startedAt] когда раздали; без него надбавки за скорость нет.
 * @returns {number} сколько очков дала победа.
 */
export function cupWin(startedAt = 0) {
  const { points } = winBonus(Date.now() - startedAt);
  vault.addKlondikeScore(points);
  sendCupScore();
  return points;
}
