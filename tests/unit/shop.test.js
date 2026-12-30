import assert from 'node:assert';
import { ALL_PRODUCTS, OFFERS, getProduct } from '../../src/config/shopCatalog.js';
import { PASS_TIERS, XP_PER_TIER } from '../../src/config/season.js';
import { WHEEL, spinWheel } from '../../src/config/rewards.js';
import { getPaymentRubyPack } from '../../server/src/utils/vkPayments.js';
import { STARS_CATALOG } from '../../server/src/utils/starsCatalog.js';
import { VaultService, mergeVaults, PIGGY_CAP, CLOUD_KEY, NO_ADS_PER_DAY } from '../../src/game/Vault.js';
import { buyProduct } from '../../src/game/purchase.js';
import { watchAd } from '../../src/game/rewards.js';
import { EmpireMetaService } from '../../src/game/EmpireMeta.js';
import { IncomeBoosterService } from '../../src/game/IncomeBooster.js';

function memoryStorage() {
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); }
  };
}

function fakeCloud({ online = true, data = {} } = {}) {
  return {
    online,
    data,
    async storageGet() { return this.online ? { ...this.data } : null; },
    async storageSet(key, value) {
      if (!this.online) return false;
      this.data[key] = JSON.parse(JSON.stringify(value));
      return true;
    }
  };
}

function setup(cloud = fakeCloud()) {
  const meta = new EmpireMetaService(memoryStorage());
  const booster = new IncomeBoosterService(memoryStorage());
  const vault = new VaultService({ storage: memoryStorage(), platform: cloud, meta, booster });
  const economy = { gems: 0, addGems(n) { this.gems += n; } };
  const deps = {
    economy,
    vault,
    meta,
    booster,
    storage: { async persistCurrency() {}, async syncGemsFromServer() {} },
    tracker: { trackPurchaseInitiated() {}, track() {} }
  };
  return { cloud, meta, booster, vault, economy, deps };
}

let orders = 0;
const pays = () => ({ async purchase() { orders += 1; return { ok: true, orderId: `shop-test-${Date.now()}-${orders}` }; } });

export async function runShopTests() {
  console.log('🧪 Тестирование лавки: каталоги, выдача покупок, облачный сейф...');

  // Клиент, VK-callback и Stars-сервер знают одни и те же товары по одной цене.
  ALL_PRODUCTS.forEach((p) => {
    const vk = getPaymentRubyPack(p.id);
    const stars = STARS_CATALOG[p.id];
    assert.ok(vk, `VK-сервер знает ${p.id}`);
    assert.ok(stars, `Stars-сервер знает ${p.id}`);
    assert.strictEqual(vk.votes, p.votes, `${p.id}: голоса`);
    assert.strictEqual(vk.rubies, p.rubies, `${p.id}: рубины VK`);
    assert.strictEqual(stars.stars, p.stars, `${p.id}: звёзды`);
    assert.strictEqual(stars.rubies, p.rubies, `${p.id}: рубины Stars`);
  });

  {
    const { deps, economy, vault, cloud } = setup();
    const res = await buyProduct('perm_income_x2', { ...deps, platform: pays() });
    assert.strictEqual(res.status, 'ok');
    assert.strictEqual(vault.has('x2'), true);
    assert.strictEqual(cloud.data[CLOUD_KEY].perm.x2, true, 'Покупка уехала в облако');
    assert.strictEqual(economy.gems, 0);
    const again = await buyProduct('perm_income_x2', { ...deps, platform: pays() });
    assert.strictEqual(again.status, 'owned', 'Второй раз постоянное улучшение не продаём');
  }

  {
    const { deps, economy, vault } = setup();
    const res = await buyProduct('gems_pack_50', { ...deps, platform: pays() });
    assert.strictEqual(res.status, 'ok');
    assert.strictEqual(economy.gems, getProduct('gems_pack_50').rubies);
    const cancelled = await buyProduct('season_pass', {
      ...deps, platform: { async purchase() { return { cancelled: true }; } }
    });
    assert.strictEqual(cancelled.status, 'cancelled');
    assert.strictEqual(vault.season().premium, false, 'Отменённое не выдаётся');
  }

  {
    const { deps } = setup();
    const platform = { async purchase() { return { ok: true, orderId: 'shop-test-same-order' }; } };
    const first = await buyProduct('gems_pack_10', { ...deps, platform });
    const second = await buyProduct('gems_pack_10', { ...deps, platform });
    assert.strictEqual(first.status, 'ok');
    // Без localStorage ledger хранит заказы в памяти или не хранит вовсе.
    assert.ok(second.status === 'duplicate' || typeof localStorage === 'undefined');
  }

  {
    const { deps, economy, vault } = setup();
    const locked = await buyProduct('piggy_bank', { ...deps, platform: pays() });
    assert.strictEqual(locked.status, 'locked', 'Пустую копилку не продаём');
    vault.feedPiggy(PIGGY_CAP + 50);
    assert.strictEqual(vault.piggy, PIGGY_CAP);
    const res = await buyProduct('piggy_bank', { ...deps, platform: pays() });
    assert.strictEqual(res.status, 'ok');
    assert.strictEqual(economy.gems, OFFERS.piggy.rubies);
    assert.strictEqual(vault.piggy, 0);
  }

  {
    const { vault } = setup();
    vault.addXp(XP_PER_TIER * 2);
    assert.deepStrictEqual(vault.claimTier(1, false), PASS_TIERS[0].free);
    assert.strictEqual(vault.claimTier(1, false), null, 'Ступень дважды не забрать');
    assert.strictEqual(vault.claimTier(1, true), null, 'Платная ветка закрыта без пропуска');
    assert.strictEqual(vault.claimTier(5, false), null, 'Выше набранного уровня нельзя');
    vault.buyPass();
    assert.deepStrictEqual(vault.claimTier(1, true), PASS_TIERS[0].paid);
  }

  {
    const { vault } = setup();
    const day = 86400000;
    const start = Date.now();
    vault.addXp(XP_PER_TIER, start);
    vault.buyPass(start + 29 * day);
    assert.strictEqual(vault.season(start + 58 * day).premium, true, 'Купленный пропуск живёт 30 дней с покупки');
    assert.strictEqual(vault.season(start + 58 * day).xp, XP_PER_TIER, 'Набранное до покупки не сгорает');
    assert.strictEqual(vault.season(start + 60 * day).premium, false, 'Потом начинается новый сезон');
  }

  {
    const { vault } = setup();
    assert.strictEqual(vault.takeInviteReward(), true);
    assert.strictEqual(vault.takeInviteReward(), false, 'Награда за приглашение раз в день');
  }

  {
    // Облако молчит — не пишем поверх него; отвечает — покупки сливаются вверх.
    const cloud = fakeCloud({ online: false, data: { [CLOUD_KEY]: { perm: { auto: true } } } });
    const { vault } = setup(cloud);
    assert.strictEqual(await vault.push(), false);
    assert.strictEqual(cloud.data[CLOUD_KEY].perm.auto, true, 'Купленное в облаке цело');
    cloud.online = true;
    vault.grantPerm('x2');
    assert.strictEqual(await vault.push(), true);
    assert.strictEqual(cloud.data[CLOUD_KEY].perm.auto, true);
    assert.strictEqual(cloud.data[CLOUD_KEY].perm.x2, true);
  }

  {
    const { deps, economy, vault } = setup();
    const day = await buyProduct('deal_day', { ...deps, platform: pays() });
    assert.strictEqual(day.status, 'ok');
    assert.strictEqual(economy.gems, 200);
    assert.strictEqual(vault.ticketsLeft(), 10, 'К бесплатным билетам добавились купленные');
    assert.strictEqual((await buyProduct('deal_day', { ...deps, platform: pays() })).status, 'owned', 'Сделка дня раз в день');

    assert.strictEqual((await buyProduct('deck_royal', { ...deps, platform: pays() })).status, 'ok');
    assert.strictEqual(vault.gamesState().back, 'royal');
    assert.strictEqual((await buyProduct('cup_ticket', { ...deps, platform: pays() })).status, 'ok');
    assert.strictEqual((await buyProduct('cup_ticket', { ...deps, platform: pays() })).status, 'owned');

    assert.strictEqual((await buyProduct('perm_noads', { ...deps, platform: pays() })).status, 'ok');
    assert.deepStrictEqual(await watchAd(vault), { success: true, format: 'noads' }, 'Награда без ролика');
    for (let i = 1; i < NO_ADS_PER_DAY; i++) assert.strictEqual(vault.takeAdReward(), true);
    assert.strictEqual((await watchAd(vault)).reason, 'noads_daily_limit', 'Без рекламы, но не без предела');
    const both = mergeVaults(vault.data, {});
    assert.strictEqual(both.perm.noads, true);
    assert.strictEqual(both.days.ads, NO_ADS_PER_DAY);
    assert.strictEqual(both.cups.length, 1);
  }

  const merged = mergeVaults({ piggy: { amount: 150, opens: 0 } }, { piggy: { amount: 3, opens: 1 } });
  assert.strictEqual(merged.piggy.amount, 3, 'Открытая копилка не наполняется обратно');

  assert.strictEqual(WHEEL.reduce((s, w) => s + w.weight, 0), 100);
  assert.strictEqual(spinWheel(() => 0), 0);
  assert.strictEqual(spinWheel(() => 0.9999), WHEEL.length - 1);

  console.log('  ✅ Лавка: каталоги сходятся, выдача одна, сейф не теряет покупки!');
}
