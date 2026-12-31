/**
 * Подписки VK Payments: описание товара, разбор уведомлений и правило «действует ли».
 * https://dev.vk.ru/ru/api/payments/notifications/subscription-status-change
 *
 * Продления VK не присылает: подписка действует, пока не пришла отмена.
 */
import { PHOTO_URL, normalizeVkPaymentParams, verifyVkPaymentSig, vkPaymentError } from './vkPayments.js';

export const VK_SUBSCRIPTIONS = [
  { id: 'sub_royal_30', title: 'Царская подписка', period: 30, price: 15 }
];

/** Сколько VK может держать описание товара у себя, секунды. */
const ITEM_CACHE_SECONDS = 3600;
const STATUSES = ['chargeable', 'active', 'cancelled'];
const TYPES = /^(get_subscription|subscription_status_change)(_test)?$/;

export function isVkSubscriptionNotification(params = {}) {
  return TYPES.test(String(params.notification_type || ''));
}

export function getSubscription(itemId) {
  return VK_SUBSCRIPTIONS.find((s) => s.id === String(itemId || '')) || null;
}

function asVkInt(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
}

/**
 * @returns {{reply: object, record?: object}} record — то, что обязано лечь в базу ДО ответа.
 */
export function handleVkSubscriptionNotification(params = {}, secret = '') {
  const p = normalizeVkPaymentParams(params);
  // Подписка выдаёт настоящие блага: без секрета и верной подписи отказываем всегда.
  if (!verifyVkPaymentSig(p, secret)) return { reply: vkPaymentError(10, 'Invalid signature') };

  const type = String(p.notification_type || '');
  const item = getSubscription(p.item_id || p.item);
  if (!item) return { reply: vkPaymentError(20, 'Unknown item') };

  if (type.startsWith('get_subscription')) {
    return {
      reply: {
        response: {
          item_id: item.id,
          title: item.title,
          photo_url: PHOTO_URL,
          period: item.period,
          price: item.price,
          expiration: ITEM_CACHE_SECONDS
        }
      }
    };
  }

  const subscriptionId = asVkInt(p.subscription_id);
  const userId = asVkInt(p.user_id);
  if (!subscriptionId || !userId || !STATUSES.includes(p.status)) {
    return { reply: vkPaymentError(11, 'Bad subscription notification') };
  }
  return {
    // app_order_id обязан быть своим у каждого заказа и тем же при повторе.
    reply: { response: { subscription_id: subscriptionId, app_order_id: subscriptionId } },
    record: {
      subscriptionId,
      test: type.endsWith('_test'),
      userKey: String(userId),
      itemId: item.id,
      status: p.status,
      pendingCancel: p.pending_cancel === '1',
      nextBillTime: asVkInt(p.next_bill_time),
      price: asVkInt(p.item_price),
      cancelReason: p.cancel_reason || ''
    }
  };
}

/** Не сохранили: ошибка не критическая, VK пришлёт уведомление ещё раз. */
export function vkRetryLater() {
  return { error: { error_code: 2, error_msg: 'Temporary database error', critical: false } };
}

/**
 * Голоса списываются только после положительного ответа, поэтому сначала база.
 * @param save (record) => Promise — бросает, если записать не удалось.
 */
export async function processVkSubscriptionNotification(params, secret, save) {
  const { reply, record } = handleVkSubscriptionNotification(params, secret);
  if (!record) return { reply };
  try {
    await save(record);
  } catch (e) {
    console.warn('[vk-pay] подписка не сохранилась:', e && e.message);
    return { reply: vkRetryLater() };
  }
  return { reply, record };
}

export function isSubscriptionActive(sub, nowSec) {
  if (!sub || sub.status === 'cancelled') return false;
  return !(sub.pendingCancel && sub.nextBillTime <= nowSec);
}

/** Ответ игре по всем подпискам игрока. Из действующих берём ту, что не отменяется. */
export function subscriptionStatus(subs = [], nowSec = Math.floor(Date.now() / 1000)) {
  const best = subs
    .filter((s) => isSubscriptionActive(s, nowSec))
    .sort((a, b) => Number(a.pendingCancel) - Number(b.pendingCancel) || b.nextBillTime - a.nextBillTime)[0];
  if (!best) return { active: false };
  return {
    active: true,
    // Мост VK принимает номер подписки строкой.
    subscriptionId: String(best.subscriptionId),
    pendingCancel: Boolean(best.pendingCancel),
    nextBillTime: best.nextBillTime
  };
}
