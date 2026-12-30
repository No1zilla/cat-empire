import { BALANCE } from '../config/balance.js';

/**
 * Сколько котиков «Заполнить» может купить за монеты. Бесплатного пути нет.
 */
export function quoteFillAll(freeSlotsCount, coins, { maxLevel = 1, baseIncome = 0, spawnLevel = 1 } = {}) {
  const slots = Math.max(0, Number(freeSlotsCount) || 0);
  const perCat = BALANCE.calculateCatIncome(spawnLevel);
  const purse = Math.max(0, Number(coins) || 0);

  let cost = 0;
  let count = 0;
  let fullCost = 0;

  for (let i = 0; i < slots; i++) {
    const catCost = BALANCE.calculateCatCost(maxLevel, baseIncome + i * perCat);
    fullCost += catCost;
    if (purse >= cost + catCost) {
      cost += catCost;
      count++;
    }
  }

  return { count, cost, fullCost, freeSlotsCount: slots };
}

export default quoteFillAll;
