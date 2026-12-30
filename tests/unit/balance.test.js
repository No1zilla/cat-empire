import assert from 'node:assert';
import { BALANCE } from '../../src/config/balance.js';
import { quoteFillAll } from '../../src/game/fillAllPurchase.js';

/** Игрок с тремя заходами в день: сколько дней и слияний до 15 уровня. */
function daysToTop(multiplier, offlineRate) {
  const cats = Array(16).fill(0);
  cats[1] = 8;
  let coins = BALANCE.INITIAL_COINS;
  let max = 1;
  let merges = 0;
  let clock = 0;
  const income = () => cats.reduce((sum, n, l) => (l ? sum + n * BALANCE.calculateCatIncome(l) : sum), 0);
  const mergeOne = () => {
    const l = cats.findIndex((n, i) => i > 0 && i < 15 && n >= 2);
    if (l < 0) return false;
    cats[l] -= 2;
    cats[l + 1] += 1;
    merges += 1;
    if (l + 1 > max) {
      max = l + 1;
      const spawn = BALANCE.getSpawnCatLevel(max, 0);
      for (let k = 1; k < spawn; k++) { cats[spawn] += cats[k]; cats[k] = 0; }
    }
    return true;
  };
  const play = (seconds) => {
    for (let left = seconds; left > 0 && max < 15;) {
      let step = 1;
      const price = BALANCE.calculateCatCost(max, income());
      if (mergeOne()) step = 1.1;
      else if (coins >= price && cats.reduce((a, b) => a + b, 0) < 25) {
        coins -= price;
        cats[BALANCE.getSpawnCatLevel(max, 0)] += 1;
        step = 0.25;
      }
      coins += income() * multiplier * step;
      left -= step;
      clock += step;
    }
  };
  play(900);
  for (let visit = 0; max < 15 && visit < 300; visit++) {
    const away = [8, 6, 10][visit % 3] * 3600;
    clock += away;
    coins += Math.min(28800, away) * income() * multiplier * offlineRate;
    play(720);
  }
  return { days: Math.round(clock / 8640) / 10, merges };
}

export function runBalanceTests() {
  console.log('🧪 Тестирование формул баланса и цен (src/config/balance.js)...');

  // 1. Цена кота: секунды дохода по лучшему уровню
  assert.strictEqual(BALANCE.calculateCatCost(1, 0), 1, 'Бесплатных котов нет');
  assert.strictEqual(BALANCE.calculateCatCost(1, 8), 2);
  assert.strictEqual(BALANCE.calculateCatCost(12, 2048), 2048 * 200);
  assert.strictEqual(BALANCE.calculateCatCost(99, 10), BALANCE.calculateCatCost(15, 10), 'Выше таблицы — последняя строка');
  assert.strictEqual(BALANCE.CAT_PRICE_SECONDS.length, 15);
  BALANCE.CAT_PRICE_SECONDS.reduce((prev, now) => { assert.ok(now >= prev, 'Дальше — не дешевле'); return now; });

  // Кот из лотка растёт следом за игроком
  assert.deepStrictEqual([1, 7, 8, 9, 12, 15].map((l) => BALANCE.getSpawnCatLevel(l, 0)), [1, 1, 1, 2, 5, 8]);
  assert.strictEqual(BALANCE.getSpawnCatLevel(3, 15), 2, 'После первой мяты не ниже второго');
  assert.strictEqual(BALANCE.getSpawnCatLevel(12, 15), 5);

  // Первое «Заполнить» новичку по карману: 8 котов на поле, 100 монет
  const first = quoteFillAll(17, BALANCE.INITIAL_COINS, { maxLevel: 1, baseIncome: 8, spawnLevel: 1 });
  assert.strictEqual(first.count, 17);

  // Болезнь старого баланса: ×2 и ночь не ускоряли игру. Теперь обязаны.
  const free = daysToTop(1, 0.5);
  const throne = daysToTop(2, 0.5);
  assert.ok(free.days >= 3 && free.days <= 9, `Мир за ${free.days} дн.`);
  assert.ok(throne.days <= free.days * 0.7, `Трон: ${throne.days} против ${free.days} дн.`);
  assert.ok(free.merges < 1500, `Слияний до вершины: ${free.merges}`);

  // 2. Формула пассивного дохода: 2^(level - 1)
  assert.strictEqual(BALANCE.calculateCatIncome(1), 1, 'Доход кота 1 ур должен быть 1');
  assert.strictEqual(BALANCE.calculateCatIncome(2), 2, 'Доход кота 2 ур должен быть 2');
  assert.strictEqual(BALANCE.calculateCatIncome(3), 4, 'Доход кота 3 ур должен быть 4');
  assert.strictEqual(BALANCE.calculateCatIncome(6), 32, 'Доход кота 6 ур должен быть 32');

  // 3. Расчёт общего дохода сетки
  const mockGrid = [{ level: 1 }, { level: 2 }, { level: 3 }, null];
  assert.strictEqual(BALANCE.calculateTotalGridIncome(mockGrid), 1 + 2 + 4, 'Общий доход сетки должен быть 7');

  console.log('  ✅ Единый модуль баланса BALANCE прошел все автоматические тесты!');
}
