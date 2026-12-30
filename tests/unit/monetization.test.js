import assert from 'node:assert';
import crypto from 'node:crypto';
import {
  RUBY_PACKS,
  getRubyPack,
  INCOME_BOOSTER_MS,
  INCOME_BOOSTER_MULTIPLIER,
  RUBY_AD_REWARD,
  STARTER_TRIBUTE_ACTIONS,
  OUT_OF_RUBIES_ACTIONS
} from '../../src/config/rubyShop.js';
import { IncomeBoosterService } from '../../src/game/IncomeBooster.js';
import { Economy } from '../../src/game/Economy.js';
import { EmpireMetaService } from '../../src/game/EmpireMeta.js';
import { rollIdolReward, IDOL_REWARDS } from '../../src/game/idolRewards.js';
import { BALANCE } from '../../src/config/balance.js';
import { getCatData, setCatWorld } from '../../src/utils/catVisuals.js';
import { getLiveOpsLayout } from '../../src/game/liveOpsLayout.js';
import {
  getPaymentRubyPack,
  handleVkPaymentNotification,
  verifyVkPaymentSig
} from '../../server/src/utils/vkPayments.js';

function memoryStorage(seed = {}) {
  const map = { ...seed };
  return {
    getItem: (key) => (Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null),
    setItem: (key, value) => { map[key] = String(value); }
  };
}

function signPayment(params, secret) {
  const keys = Object.keys(params).filter((key) => key !== 'sig').sort();
  const raw = keys.map((key) => `${key}=${params[key]}`).join('') + secret;
  return crypto.createHash('md5').update(raw).digest('hex');
}

export function runMonetizationTests() {
  console.log('🧪 Тестирование кассы: паки рубинов, 2× бустер, callback VK...');

  assert.deepStrictEqual(RUBY_PACKS.map((pack) => pack.id), [
    'gems_pack_10',
    'gems_pack_50',
    'gems_pack_150',
    'gems_pack_450',
    'gems_pack_1400'
  ]);
  assert.strictEqual(getRubyPack('gems_pack_10').rubies, 10);
  assert.strictEqual(getRubyPack('gems_pack_10').votes, 1);
  assert.strictEqual(getRubyPack('gems_pack_50').rubies, 50);
  assert.strictEqual(getRubyPack('gems_pack_50').votes, 4);
  assert.strictEqual(getRubyPack('gems_pack_150').rubies, 150);
  assert.strictEqual(getRubyPack('gems_pack_150').votes, 10);
  assert.strictEqual(getRubyPack('unknown'), null);
  assert.strictEqual(RUBY_AD_REWARD, 5);
  assert.deepStrictEqual(OUT_OF_RUBIES_ACTIONS, ['ad', 'shop', 'close']);
  assert.ok(STARTER_TRIBUTE_ACTIONS.includes('ad'), 'У ларца есть ролик, не только голоса');
  assert.ok(STARTER_TRIBUTE_ACTIONS.includes('votes'));
  assert.strictEqual(STARTER_TRIBUTE_ACTIONS[0], 'votes');
  assert.strictEqual(OUT_OF_RUBIES_ACTIONS[0], 'ad', 'На Соединить без рубинов первой идёт реклама');
  assert.strictEqual(INCOME_BOOSTER_MS, 30 * 60 * 1000);
  assert.strictEqual(INCOME_BOOSTER_MULTIPLIER, 2);

  const clientIds = RUBY_PACKS.map((pack) => pack.id);
  clientIds.forEach((id) => {
    const serverPack = getPaymentRubyPack(id);
    const clientPack = getRubyPack(id);
    assert.ok(serverPack, `Сервер должен знать пак ${id}`);
    assert.strictEqual(serverPack.rubies, clientPack.rubies);
    assert.strictEqual(serverPack.votes, clientPack.votes);
  });

  const now = 1_700_000_000_000;
  const booster = new IncomeBoosterService(memoryStorage());
  assert.strictEqual(booster.isActive(now), false);
  assert.strictEqual(booster.getMultiplier(now), 1);
  assert.strictEqual(booster.remainingMs(now), 0);

  const expiresAt = booster.activate(now);
  assert.strictEqual(expiresAt, now + INCOME_BOOSTER_MS);
  assert.strictEqual(booster.isActive(now + 1000), true);
  assert.strictEqual(booster.getMultiplier(now + 1000), 2);
  assert.strictEqual(booster.remainingMs(now + 1000), INCOME_BOOSTER_MS - 1000);
  assert.strictEqual(booster.isActive(expiresAt), false);
  assert.strictEqual(booster.getMultiplier(expiresAt), 1);

  const restored = new IncomeBoosterService(memoryStorage({
    cat_empire_booster_expires_at: String(now + 60_000)
  }));
  assert.strictEqual(restored.isActive(now), true, 'Бустер должен переживать рестарт');
  assert.strictEqual(restored.remainingMs(now), 60_000);

  const economy = new Economy({
    slots: [{ level: 1 }, { level: 2 }, null]
  });
  economy.setBalance(0, 0);
  assert.strictEqual(economy.incomePerSecond, 3, '1 + 2 дохода без бустера');
  economy.setBuffs(0, 2);
  assert.strictEqual(economy.incomePerSecond, 6, 'Доход ×2 на 30 мин');
  economy.setBuffs(0, 1);
  assert.strictEqual(economy.incomePerSecond, 3);

  // Игра сверяет ×2 в каждом оповещении. Раньше это кончалось переполнением стека: у купившего
  // трон игра не запускалась вовсе.
  let wanted = 1;
  let updates = 0;
  economy.onUpdate = () => {
    updates += 1;
    if (economy.incomeMultiplier !== wanted || economy.mintPercent !== 10) economy.setBuffs(10, wanted);
  };
  wanted = 2;
  economy.setBalance(0, 0);
  assert.strictEqual(economy.incomeMultiplier, 2, 'Множитель выставился сам');
  assert.ok(updates <= 3, `Оповещений ${updates}: пересчёт ходит по кругу`);

  const secret = 'test_secret';
  const getItem = {
    app_id: '1',
    item: 'gems_pack_50',
    notification_type: 'get_item',
    user_id: '7'
  };
  getItem.sig = signPayment(getItem, secret);
  assert.strictEqual(verifyVkPaymentSig(getItem, secret), true);

  const itemTest = {
    app_id: '54702054',
    item: 'gems_pack_10',
    notification_type: 'get_item_test',
    user_id: '816275327'
  };
  itemTest.sig = signPayment(itemTest, secret);
  const itemTestRes = handleVkPaymentNotification(itemTest, secret);
  assert.strictEqual(itemTestRes.response.item_id, 'gems_pack_10');
  assert.strictEqual(itemTestRes.response.price, 1);
  assert.strictEqual(typeof itemTestRes.response.price, 'number');
  assert.ok(itemTestRes.response.title.length <= 48);
  assert.strictEqual(itemTestRes.response.discount, undefined);

  const badSig = { ...getItem, sig: 'deadbeef' };
  const badRes = handleVkPaymentNotification(badSig, secret);
  assert.strictEqual(badRes.error.error_code, 10);
  assert.strictEqual(badRes.error.critical, true);

  const unknown = {
    notification_type: 'get_item',
    item: 'gems_pack_999'
  };
  unknown.sig = signPayment(unknown, secret);
  const unknownRes = handleVkPaymentNotification(unknown, secret);
  assert.strictEqual(unknownRes.error.error_code, 20);

  const order = {
    order_id: '2044861',
    notification_type: 'order_status_change',
    status: 'chargeable'
  };
  order.sig = signPayment(order, secret);
  const orderRes = handleVkPaymentNotification(order, secret);
  assert.strictEqual(orderRes.response.order_id, 2044861);
  assert.strictEqual(typeof orderRes.response.order_id, 'number');
  assert.strictEqual(orderRes.response.app_order_id, 2044861);

  assert.strictEqual(getRubyPack('starter_tribute_5').votes, 5);
  assert.strictEqual(getRubyPack('edict_seven_nights').rubies, 40);
  assert.strictEqual(getPaymentRubyPack('starter_tribute_5').votes, 5);
  assert.strictEqual(getPaymentRubyPack('edict_seven_nights').votes, 8);

  assert.strictEqual(BALANCE.mintForClearedWorld(1), 15);
  assert.strictEqual(BALANCE.getSpawnCatLevel(1, 15), 2);
  assert.strictEqual(BALANCE.getSpawnCatLevel(1, 0), 1);

  const meta = new EmpireMetaService(memoryStorage());
  meta.noteBest(1, 15);
  const flown = meta.flyToNextWorld(15);
  assert.strictEqual(flown.worldIndex, 2);
  assert.strictEqual(flown.worldsCleared, 1);
  assert.strictEqual(flown.mint, 15);
  assert.strictEqual(meta.bestFor(1), 15);

  const edictNow = now;
  meta.activateEdict(edictNow);
  assert.strictEqual(meta.isEdictActive(edictNow + 1000), true);
  assert.strictEqual(meta.claimEdictDaily(edictNow), 8);
  assert.strictEqual(meta.claimEdictDaily(edictNow), null);

  assert.strictEqual(meta.idolRemaining(edictNow), 3);
  assert.strictEqual(meta.recordIdolOffering(edictNow), true);
  assert.strictEqual(meta.idolRemaining(edictNow), 2);

  const weights = IDOL_REWARDS.reduce((s, r) => s + r.weight, 0);
  assert.strictEqual(weights, 100);
  assert.strictEqual(rollIdolReward(() => 0).id, 'handful');
  const mintDream = rollIdolReward(() => 0.99, 0);
  assert.strictEqual(mintDream.rubies, 5, 'Без мяты идол даёт рубины, не мяту');

  setCatWorld(2);
  assert.strictEqual(getCatData(15).name, 'Кото-Бог дюн');
  setCatWorld(1);
  assert.strictEqual(getCatData(15).name, 'Кото-Бог');

  const freshField = getLiveOpsLayout({ edictActive: false });
  assert.strictEqual(freshField.visible, false, 'На поле нет идола, 2× и витрины указа');
  assert.strictEqual(freshField.mode, 'hidden');

  const afterMerge = getLiveOpsLayout({ edictActive: false });
  assert.strictEqual(afterMerge.visible, false, 'После слияния рекламный ряд не появляется');
  assert.strictEqual(afterMerge.mode, 'hidden');

  const withEdict = getLiveOpsLayout({
    edictActive: true,
    canClaimDaily: true,
    edictRemainingMs: 3 * 24 * 60 * 60 * 1000
  });
  assert.strictEqual(withEdict.mode, 'ration');
  assert.ok(String(withEdict.left).includes('Паёк'));
  assert.strictEqual(withEdict.right, null);

  const portal = getLiveOpsLayout({ pendingFlight: true, idolUnlocked: false });
  assert.strictEqual(portal.mode, 'portal');
  assert.strictEqual(portal.left, 'Портал открыт');

  const minted = new Economy({ slots: [{ level: 1 }, { level: 2 }, null] });
  minted.setBalance(0, 0);
  minted.setBuffs(100);
  assert.strictEqual(minted.incomePerSecond, 6, 'Мята +100% к доходу 3');

  console.log('  ✅ Касса, бустер 2×, земля дюн, ларец/указ/идол прошли автотесты');
}
