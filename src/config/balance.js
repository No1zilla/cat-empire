/**
 * Единый модуль баланса и математических формул «Империи Котиков»
 */

export const BALANCE = {
  // Начальные значения
  INITIAL_COINS: 100,
  INITIAL_GEMS: 10,
  INITIAL_MAX_LEVEL: 1,

  /**
   * Сколько секунд дохода стоит кот, по лучшему открытому уровню (индекс 0 = уровень 1).
   * Числа подобраны на модели: три захода в день — мир за 5 дней, один — за две недели.
   * Раньше кот на любом уровне стоил ровно секунду: монеты ничего не ограничивали,
   * а ×2, офлайн и мешки монет не ускоряли игру ни на минуту.
   */
  CAT_PRICE_SECONDS: [0.2, 0.2, 0.4, 0.6, 0.8, 1, 2.5, 7, 18, 45, 100, 200, 380, 600, 600],

  /** На сколько уровней кот из лотка ниже лучшего: новый уровень — это 128 котов, а не тысячи. */
  SPAWN_GAP: 7,

  /** Цена кота. baseIncome — доход поля без ускорений: купленное ×2 не должно поднимать цены. */
  calculateCatCost(maxUnlockedLevel = 1, baseIncome = 0) {
    const table = BALANCE.CAT_PRICE_SECONDS;
    const level = Math.max(1, Math.min(table.length, Math.floor(Number(maxUnlockedLevel) || 1)));
    return Math.max(1, Math.round(table[level - 1] * Math.max(0, Number(baseIncome) || 0)));
  },

  // Кот из лотка взрослеет вместе с игроком; после первой мяты — не ниже 2 ур.
  getSpawnCatLevel(maxUnlockedLevel = 1, mintPercent = 0) {
    const floor = Number(mintPercent) >= 15 ? 2 : 1;
    return Math.max(floor, (Number(maxUnlockedLevel) || 1) - BALANCE.SPAWN_GAP);
  },

  mintForClearedWorld(worldsCleared = 1) {
    const n = Math.max(1, Number(worldsCleared) || 1);
    return 10 + n * 5;
  },

  // Пассивный доход котика уровня N = 2^(level - 1)
  calculateCatIncome(level) {
    const l = Number(level) || 1;
    return Math.pow(2, l - 1);
  },

  // Рассчитать доход всей сетки
  calculateTotalGridIncome(slots) {
    if (!Array.isArray(slots)) return 0;
    return slots.reduce((total, cat) => {
      if (cat && cat.level) {
        return total + BALANCE.calculateCatIncome(cat.level);
      }
      return total;
    }, 0);
  }
};

export default BALANCE;
