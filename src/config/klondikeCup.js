/** Турнир косынки: очки за победу и призы. Числа повторены в server/src/utils/klondikeCup.js. */
export const WIN_POINTS = 100;
/** [быстрее стольких минут, надбавка] — от самой щедрой к скромной. */
export const SPEED_BONUS = [[3, 100], [5, 50], [8, 20]];
export const MIN_POINTS_FOR_REWARD = 300;
/** [по какое место, рубинов]. Скромно: рубины — то, что игра продаёт. */
export const PRIZE_LADDER = [[1, 50], [3, 30], [10, 15], [20, 5]];

/** Очки за победу в эту секунду и сколько миллисекунд они ещё продержатся. */
export function winBonus(elapsed) {
  const tier = SPEED_BONUS.find(([minutes]) => elapsed < minutes * 60000);
  return tier
    ? { points: WIN_POINTS + tier[1], left: tier[0] * 60000 - elapsed }
    : { points: WIN_POINTS, left: 0 };
}
