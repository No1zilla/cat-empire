import assert from 'node:assert';
import { quoteFillAll } from '../../src/game/fillAllPurchase.js';

export function runFillAllTests() {
  console.log('🧪 Тестирование «Заполнить»: только за монеты, без рекламы...');

  const broke = quoteFillAll(25, 0);
  assert.strictEqual(broke.count, 0, 'При 0 монет котов не покупаем');
  assert.strictEqual(broke.cost, 0);
  assert.ok(broke.fullCost > 0, 'Цена поля остаётся платной');

  // 5 уровень: 0.8 секунды дохода за кота, каждый купленный поднимает цену следующего
  const state = { maxLevel: 5, baseIncome: 100, spawnLevel: 1 };
  const paid = quoteFillAll(10, 1000, state);
  assert.strictEqual(paid.count, 10);
  assert.strictEqual(paid.cost, 836);
  assert.strictEqual(paid.cost, paid.fullCost);

  const partial = quoteFillAll(10, 250, state);
  assert.strictEqual(partial.count, 3, 'Если монет мало — только сколько хватает');
  assert.strictEqual(partial.cost, 243);

  console.log('  ✅ Заполнить всегда за монеты, бесплатного пути нет');
}
