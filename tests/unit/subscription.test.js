import assert from 'node:assert';
import crypto from 'node:crypto';
import {
  VK_SUBSCRIPTIONS,
  handleVkSubscriptionNotification,
  isSubscriptionActive,
  isVkSubscriptionNotification,
  processVkSubscriptionNotification,
  subscriptionStatus
} from '../../server/src/utils/vkSubscriptions.js';
import { SUBSCRIPTION } from '../../src/config/shopCatalog.js';
import { VaultService, mergeVaults, SUB_CACHE_MS } from '../../src/game/Vault.js';
import { productState } from '../../src/game/purchase.js';
import { OFFERS } from '../../src/config/shopCatalog.js';
import {
  refreshSubscription, claimSubscriptionRubies, changeSubscription
} from '../../src/game/subscription.js';

const SECRET = 'test_secret';
const DAY = 24 * 60 * 60 * 1000;

function sign(params, secret = SECRET) {
  const raw = Object.keys(params).sort().map((key) => `${key}=${params[key]}`).join('') + secret;
  return { ...params, sig: crypto.createHash('md5').update(raw).digest('hex') };
}

const change = (patch = {}) => sign({
  app_id: '54702054', notification_type: 'subscription_status_change', item_id: 'sub_royal_30', item_price: '15',
  status: 'chargeable', subscription_id: '7001', user_id: '816275327', next_bill_time: '1800000000', ...patch
});

function memoryStorage() {
  const map = {};
  return { getItem: (k) => (k in map ? map[k] : null), setItem: (k, v) => { map[k] = String(v); } };
}

const newVault = () => new VaultService({ storage: memoryStorage(), platform: {} });
const vkPlatform = (box = { ok: true }) => ({
  calls: [],
  capabilities: { subscriptions: true },
  async subscription(action, params) { this.calls.push([action, params]); return box; }
});

async function serverRules() {
  const item = VK_SUBSCRIPTIONS[0];
  assert.strictEqual(item.id, SUBSCRIPTION.id);
  assert.strictEqual(item.price, SUBSCRIPTION.votes, 'Цена в игре и на сервере одна');
  assert.strictEqual(item.period, SUBSCRIPTION.days);

  const getSub = sign({ app_id: '54702054', item: 'sub_royal_30', lang: 'ru_RU', notification_type: 'get_subscription_test', order_id: '1', user_id: '5' });
  assert.strictEqual(isVkSubscriptionNotification(getSub), true);
  assert.strictEqual(isVkSubscriptionNotification({ notification_type: 'get_item' }), false);
  const info = handleVkSubscriptionNotification(getSub, SECRET);
  assert.strictEqual(info.record, undefined);
  const { response } = info.reply;
  assert.deepStrictEqual(
    [response.item_id, response.title, response.period, response.price, response.expiration],
    ['sub_royal_30', 'Царская подписка', 30, 15, 3600]
  );
  assert.ok(response.photo_url.startsWith('https://'));

  const unknown = sign({ notification_type: 'get_subscription', item: 'sub_other', user_id: '5' });
  assert.strictEqual(handleVkSubscriptionNotification(unknown, SECRET).reply.error.error_code, 20);

  // Без секрета и без верной подписи блага не выдаются.
  for (const [params, secret] of [[change(), ''], [change(), 'other'], [{ ...change(), sig: '' }, SECRET]]) {
    const res = handleVkSubscriptionNotification(params, secret);
    assert.strictEqual(res.reply.error.error_code, 10);
    assert.strictEqual(res.record, undefined);
  }
  assert.strictEqual(handleVkSubscriptionNotification(change({ status: 'refunded' }), SECRET).reply.error.error_code, 11);
  assert.strictEqual(handleVkSubscriptionNotification(change({ subscription_id: '' }), SECRET).reply.error.error_code, 11);

  const saved = [];
  const first = await processVkSubscriptionNotification(change(), SECRET, async (r) => { saved.push(r); });
  assert.deepStrictEqual(first.reply, { response: { subscription_id: 7001, app_order_id: 7001 } });
  assert.deepStrictEqual(saved[0], {
    subscriptionId: 7001, test: false, userKey: '816275327', itemId: 'sub_royal_30', status: 'chargeable',
    pendingCancel: false, nextBillTime: 1800000000, price: 15, cancelReason: ''
  });
  const again = await processVkSubscriptionNotification(change(), SECRET, async () => {});
  assert.deepStrictEqual(again.reply, first.reply, 'Повтор получает тот же ответ');
  const test = await processVkSubscriptionNotification(change({ notification_type: 'subscription_status_change_test' }), SECRET, async () => {});
  assert.strictEqual(test.record.test, true);

  const lost = await processVkSubscriptionNotification(change(), SECRET, async () => { throw new Error('db down'); });
  assert.deepStrictEqual([lost.reply.error.error_code, lost.reply.error.critical], [2, false], 'Не сохранили — VK повторит');
  assert.strictEqual(lost.record, undefined);

  const now = 1000;
  assert.strictEqual(isSubscriptionActive({ status: 'chargeable', nextBillTime: 0 }, now), true);
  assert.strictEqual(isSubscriptionActive({ status: 'active', nextBillTime: 1 }, now), true, 'Продления не приходят');
  assert.strictEqual(isSubscriptionActive({ status: 'active', pendingCancel: true, nextBillTime: now + 1 }, now), true);
  assert.strictEqual(isSubscriptionActive({ status: 'active', pendingCancel: true, nextBillTime: now }, now), false);
  assert.strictEqual(isSubscriptionActive({ status: 'cancelled', nextBillTime: now + 100 }, now), false);

  assert.deepStrictEqual(subscriptionStatus([], now), { active: false });
  assert.deepStrictEqual(subscriptionStatus([
    { subscriptionId: '1', status: 'cancelled', nextBillTime: 9000 },
    { subscriptionId: '2', status: 'active', pendingCancel: true, nextBillTime: 8000 },
    { subscriptionId: '3', status: 'active', pendingCancel: false, nextBillTime: 2000 }
  ], now), { active: true, subscriptionId: '3', pendingCancel: false, nextBillTime: 2000 });
}

function vaultRules() {
  const vault = newVault();
  const now = Date.now();
  assert.strictEqual(vault.has('auto'), false);
  vault.setSubscription({ active: true, subscriptionId: '7', nextBillTime: Math.floor((now + 30 * DAY) / 1000) }, now);
  assert.strictEqual(vault.data.sub.until, now + SUB_CACHE_MS);
  assert.strictEqual(vault.has('auto') && vault.has('noads'), true);
  assert.strictEqual(vault.has('x2') || vault.has('offline'), false, 'Подписка даёт только два улучшения');
  assert.strictEqual(vault.owns('auto'), false);
  assert.strictEqual(productState(OFFERS.helper, { vault }), 'ready', 'Подписчик может купить насовсем');
  assert.strictEqual(productState(OFFERS.noads, { vault }), 'ready');
  assert.strictEqual(vault.subActive(now + SUB_CACHE_MS), false, 'Без вестей от сервера кэш кончается');

  assert.strictEqual(vault.takeSubRubies(now), true);
  assert.strictEqual(vault.takeSubRubies(now), false, 'Раз в день');
  assert.strictEqual(vault.takeSubRubies(now - DAY), false, 'Часы назад не дают второй раз');
  assert.strictEqual(vault.takeSubRubies(now + DAY), true);

  const end = Math.floor((now + DAY) / 1000);
  vault.setSubscription({ active: true, subscriptionId: '7', pendingCancel: true, nextBillTime: end }, now);
  assert.strictEqual(vault.data.sub.until, end * 1000, 'Отменённая кончается вместе с оплаченным сроком');

  // Свежее «нет» не должно воскреснуть из старого облака, а день выдачи — потеряться.
  const stale = { sub: { at: now - 1000, until: now + SUB_CACHE_MS, id: '7', paid: '2099-01-01' } };
  vault.setSubscription({ active: false }, now);
  for (const merged of [mergeVaults(vault.data, stale), mergeVaults(stale, vault.data)]) {
    assert.strictEqual(merged.sub.until, 0);
    assert.strictEqual(merged.sub.paid, '2099-01-01');
  }
  assert.strictEqual(mergeVaults(vault.data, {}).sub.at, now);
  assert.strictEqual(vault.has('noads'), false);
  assert.strictEqual(vault.takeSubRubies(now + 2 * DAY), false);
}

async function clientFlow() {
  const vault = newVault();
  const platform = vkPlatform();
  const answer = (value) => async () => value;
  const active = { ok: true, active: true, subscriptionId: '7', pendingCancel: false, nextBillTime: 0 };

  await refreshSubscription({ vault, platform, fetchStatus: answer(active) });
  assert.strictEqual(vault.subActive(), true);
  await refreshSubscription({ vault, platform, fetchStatus: answer(null) });
  await refreshSubscription({ vault, platform, fetchStatus: answer({ error: 'Invalid launch signature' }) });
  assert.strictEqual(vault.subActive(), true, 'Сервер молчит — кэш живёт');
  await refreshSubscription({ vault, platform, fetchStatus: answer({ ok: true, active: false }) });
  assert.strictEqual(vault.subActive(), false);

  let asked = 0;
  await refreshSubscription({ vault, platform: { capabilities: {} }, fetchStatus: async () => { asked += 1; } });
  assert.strictEqual(asked, 0, 'Вне VK сервер не спрашиваем');

  const economy = { gems: 1, addGems(n) { this.gems += n; } };
  const storage = { async persistCurrency() {} };
  assert.strictEqual(claimSubscriptionRubies(economy, { vault, storage }), 0);

  const tracker = { trackPurchaseInitiated() {} };
  const wait = async () => {};
  const states = [{ ok: true, active: false }, active];
  const created = await changeSubscription('create', {
    vault, platform, tracker, wait, fetchStatus: async () => states.shift() || active
  });
  assert.strictEqual(created, 'ok', 'Дожидаемся, пока сервер увидит оплату');
  assert.deepStrictEqual(platform.calls[0], ['create', { item: 'sub_royal_30' }]);
  assert.strictEqual(claimSubscriptionRubies(economy, { vault, storage }), 15);
  assert.strictEqual(claimSubscriptionRubies(economy, { vault, storage }), 0);
  assert.strictEqual(economy.gems, 16);

  const cancel = await changeSubscription('cancel', {
    vault, platform, tracker, wait, fetchStatus: answer({ ...active, pendingCancel: true, nextBillTime: Math.floor(Date.now() / 1000) + 500 })
  });
  assert.strictEqual(cancel, 'ok');
  assert.deepStrictEqual(platform.calls[1], ['cancel', { subscription_id: '7' }]);

  const fresh = newVault();
  const closed = await changeSubscription('create', {
    vault: fresh, platform: vkPlatform({ ok: false, cancelled: true }), tracker, wait, fetchStatus: answer({ active: false })
  });
  assert.strictEqual(closed, 'cancelled');
  const slow = await changeSubscription('create', {
    vault: fresh, platform: vkPlatform(), tracker, wait, fetchStatus: answer(null)
  });
  assert.strictEqual(slow, 'pending');
  assert.strictEqual(fresh.subActive(), false, 'Без слова сервера подписку не включаем');
}

export async function runSubscriptionTests() {
  console.log('🧪 Тестирование подписки VK...');
  await serverRules();
  vaultRules();
  await clientFlow();
  console.log('  ✅ Подписка: подпись обязательна, база раньше ответа, блага только по слову сервера');
}
