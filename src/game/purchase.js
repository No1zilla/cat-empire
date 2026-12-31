/**
 * Одна дорога для всех покупок за деньги. Порядок тот же, что в orderLedger:
 * касса → проверка дубля → выдача → сохранение → только потом «заказ выдан».
 */
import { getProduct } from '../config/shopCatalog.js';
import { getPlatform } from '../platform/index.js';
import { wasOrderProcessed, markOrderProcessed } from './orderLedger.js';
import { empireMeta } from './EmpireMeta.js';
import { incomeBoosterService } from './IncomeBooster.js';
import { vault as defaultVault } from './Vault.js';
import { storageService } from '../services/StorageService.js';
import { weekId } from '../config/week.js';
import { eventTracker } from '../analytics/EventTracker.js';

/** Можно ли сейчас это купить: разовое и уже действующее не продаём дважды. */
export function productState(product, { vault = defaultVault, meta = empireMeta } = {}) {
  if (!product) return 'unknown';
  if (product.perm && vault.owns(product.perm)) return 'owned';
  if (product.pass && vault.season().premium) return 'owned';
  if (product.id === 'starter_tribute_5' && !meta.starterOpen) return 'owned';
  if (product.edict && meta.isEdictActive()) return 'owned';
  if (product.piggy && !vault.piggyFull) return 'locked';
  if (product.daily && vault.dailyBought()) return 'owned';
  if (product.back && vault.ownsBack(product.back)) return 'owned';
  if (product.cup && vault.hasCup(weekId(Date.now()))) return 'owned';
  return 'ready';
}

export async function buyProduct(id, {
  economy,
  platform = getPlatform(),
  vault = defaultVault,
  meta = empireMeta,
  booster = incomeBoosterService,
  storage = storageService,
  tracker = eventTracker
} = {}) {
  const product = getProduct(id);
  const state = productState(product, { vault, meta });
  if (state !== 'ready') return { status: state, product };

  try { tracker.trackPurchaseInitiated(product.id, product.votes, product.rubies); } catch (e) {}

  let result;
  try {
    result = await platform.purchase(product.id);
  } catch (e) {
    console.warn('purchase failed:', e);
    return { status: 'failed', product };
  }
  if (!result || result.cancelled) return { status: 'cancelled', product };
  if (result.unavailable) return { status: 'unavailable', product };
  if (!result.ok) return { status: 'failed', product };

  const orderId = result.orderId || `${product.id}:${Date.now()}`;
  if (wasOrderProcessed(orderId)) return { status: 'duplicate', product };

  // Stars: рубины начисляет сервер по вебхуку, локально добавлять нельзя.
  if (result.serverGranted) {
    if (product.rubies) await storage.syncGemsFromServer(economy);
  } else if (economy && product.rubies) {
    economy.addGems(product.rubies);
  }
  if (product.boosterMs) booster.activate(Date.now(), product.boosterMs, true);
  if (product.perm) vault.grantPerm(product.perm);
  if (product.pass) vault.buyPass();
  if (product.piggy) vault.openPiggy();
  if (product.edict) meta.activateEdict();
  if (product.tickets) vault.addTickets(product.tickets);
  if (product.daily) vault.markDaily();
  if (product.back) vault.setBack(product.back);
  if (product.cup) vault.buyCup();
  if (product.perm === 'noads') getPlatform().hideBannerAd().catch(() => {});
  if (product.id === 'starter_tribute_5') meta.claimStarter();

  try {
    await storage.persistCurrency({ gems: economy ? economy.gems : undefined });
    await vault.push();
  } catch (e) {
    console.error('Покупка не сохранилась', product.id, e);
    tracker.track('iap_grant_failed', { pack: product.id, rubies: product.rubies });
    return { status: 'unsaved', product };
  }

  markOrderProcessed(orderId);
  tracker.track('iap_purchase_completed', {
    pack: product.id, votes: product.votes, rubies: product.rubies, order_id: String(orderId)
  });
  return { status: 'ok', product };
}

export const PURCHASE_MESSAGES = {
  cancelled: 'Покупка отменена',
  unavailable: 'Покупки здесь недоступны',
  failed: 'Оплата не прошла',
  duplicate: 'Этот заказ уже зачислен',
  unsaved: 'Не сохранилось. Открой игру ещё раз',
  owned: 'Уже куплено',
  locked: 'Копилка ещё не полна'
};
