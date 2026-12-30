import assert from 'node:assert';
import { SHOP_ROW_H, SHOP_ROW_GAP, SHOP_TABS, priceLabel } from '../../src/ui/RubyShopModal.js';
import { RUBY_PACKS, OFFERS } from '../../src/config/shopCatalog.js';

export function runRubyShopHitsTests() {
  console.log('🧪 Тестирование раскладки лавки...');

  assert.ok(SHOP_ROW_H >= 60, 'Строка товара достаточно высокая под палец');
  assert.ok(SHOP_ROW_GAP >= 6, 'Соседние кнопки не слипаются');
  assert.deepStrictEqual(SHOP_TABS.map((t) => t.id), ['sets', 'big', 'forever', 'rubies', 'spend']);
  // Самая длинная вкладка обязана влезать в панель на коротком экране (700).
  const rows = Math.max(RUBY_PACKS.length, 6);
  assert.ok(rows * (SHOP_ROW_H + SHOP_ROW_GAP) <= 700 - 20 - 130, 'Вкладка без прокрутки влезает в панель');

  assert.strictEqual(priceLabel(OFFERS.starter, 'vk'), '5 голосов');
  assert.strictEqual(priceLabel(RUBY_PACKS[0], 'vk'), '1 голос');
  assert.strictEqual(priceLabel(RUBY_PACKS[1], 'vk'), '4 голоса');
  assert.strictEqual(priceLabel(RUBY_PACKS[0], 'telegram'), '50 ★');

  console.log('  ✅ Лавка: строки под палец, цены в валюте площадки!');
}
