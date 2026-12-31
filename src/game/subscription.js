/**
 * Царская подписка на стороне игры. Действует ли она, решает только сервер:
 * он получает уведомления VK об оплате и отмене.
 */
import { SUBSCRIPTION } from '../config/shopCatalog.js';
import { vault as defaultVault } from './Vault.js';
import { getPlatform } from '../platform/index.js';
import { fetchSubscription } from '../api/client.js';
import { storageService } from '../services/StorageService.js';
import { eventTracker } from '../analytics/EventTracker.js';

/** Сколько раз спрашивать сервер, пока он не увидит сделанное в окне VK. */
const TRIES = 4;
const RETRY_MS = 1500;

/** @returns ответ сервера или null, если он не ответил — тогда в сейфе всё по-старому. */
export async function refreshSubscription({ vault = defaultVault, platform = getPlatform(), fetchStatus = fetchSubscription } = {}) {
  if (!platform.capabilities.subscriptions) return null;
  const res = await fetchStatus().catch(() => null);
  if (!res || typeof res.active !== 'boolean') return null;
  vault.setSubscription(res);
  return res;
}

/** Дневные рубины подписчика. @returns сколько выдано (0 — не положено или уже получил). */
export function claimSubscriptionRubies(economy, { vault = defaultVault, storage = storageService, now } = {}) {
  if (!economy || !vault.takeSubRubies(now)) return 0;
  economy.addGems(SUBSCRIPTION.rubiesPerDay);
  Promise.resolve(storage.persistCurrency({ gems: economy.gems })).catch((e) => {
    console.warn('Рубины подписки не сохранились:', e);
  });
  return SUBSCRIPTION.rubiesPerDay;
}

const DONE = {
  create: (s) => s.active,
  cancel: (s) => !s.active || s.pendingCancel,
  resume: (s) => s.active && !s.pendingCancel
};

/**
 * @param {'create'|'cancel'|'resume'} action
 * @returns {Promise<'ok'|'pending'|'cancelled'|'failed'|'unavailable'>}
 */
export async function changeSubscription(action, {
  vault = defaultVault,
  platform = getPlatform(),
  fetchStatus = fetchSubscription,
  tracker = eventTracker,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
} = {}) {
  if (action === 'create') {
    try { tracker.trackPurchaseInitiated(SUBSCRIPTION.id, SUBSCRIPTION.votes, 0); } catch (e) {}
  }
  const box = await platform
    .subscription(action, action === 'create' ? { item: SUBSCRIPTION.id } : { subscription_id: vault.data.sub.id })
    .catch(() => ({ ok: false }));
  if (box.unavailable) return 'unavailable';

  // Спрашиваем и после отказа окна: оно могло закрыться уже после оплаты.
  for (let i = 0; i < TRIES; i++) {
    const status = await refreshSubscription({ vault, platform, fetchStatus });
    if (status && DONE[action](status)) return 'ok';
    if (!box.ok) return box.cancelled ? 'cancelled' : 'failed';
    if (i < TRIES - 1) await wait(RETRY_MS);
  }
  return 'pending';
}

export const SUBSCRIPTION_MESSAGES = {
  create: {
    ok: 'Подписка включена!',
    pending: 'VK ещё не подтвердил оплату. Загляни в игру чуть позже',
    cancelled: 'Покупка отменена',
    failed: 'Оплата не прошла',
    unavailable: 'Подписка здесь недоступна'
  },
  cancel: {
    ok: 'Подписка отменена',
    pending: 'Отмена принята, статус скоро обновится',
    cancelled: 'Подписка осталась',
    failed: 'Не получилось отменить',
    unavailable: 'Здесь отменить нельзя'
  },
  resume: {
    ok: 'Подписка возобновлена',
    pending: 'Принято, статус скоро обновится',
    cancelled: 'Ничего не изменилось',
    failed: 'Не получилось возобновить',
    unavailable: 'Здесь это недоступно'
  }
};
