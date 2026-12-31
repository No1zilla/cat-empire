import { Router } from 'express';
import pool from '../db.js';
import {
  buildChargeAnalyticsEvent,
  handleVkPaymentNotification,
  isVkChargeNotification,
  normalizeVkPaymentParams
} from '../utils/vkPayments.js';
import {
  getSubscription,
  isVkSubscriptionNotification,
  processVkSubscriptionNotification
} from '../utils/vkSubscriptions.js';
import { createSubscriptionRepo } from '../services/subscriptionRepo.js';

const router = Router();
const subscriptions = createSubscriptionRepo(pool);

export function coerceVkPaymentContentType(req, _res, next) {
  const path = String(req.path || '');
  const pay = path === '/' || path.startsWith('/api/payments');
  if (pay && req.method === 'POST') {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct || ct.startsWith('text/') || ct.includes('octet-stream')) {
      req.headers['content-type'] = 'application/x-www-form-urlencoded';
    }
  }
  next();
}

export function collectParams(req) {
  return {
    ...normalizeVkPaymentParams(req.query),
    ...normalizeVkPaymentParams(req.body)
  };
}

export function isVkPaymentPayload(req) {
  const params = collectParams(req);
  return Boolean(params.notification_type || params.item || params.item_id);
}

function sendVkReply(res, params, payload) {
  const kind = payload.response ? 'ok' : `err:${payload.error && payload.error.error_code}`;
  console.log(
    '[vk-pay]',
    params.notification_type || 'none',
    params.item || params.item_id || '-',
    kind
  );
  res.set('Content-Type', 'application/json; charset=utf-8');
  res.status(200).send(JSON.stringify(payload));
  return res;
}

const logAnalyticsFailure = (err) => console.warn('[vk-pay] analytics insert failed:', err && err.message);

export async function replyVkSubscription(params, secret, res) {
  const { reply, record } = await processVkSubscriptionNotification(params, secret, subscriptions.save);
  sendVkReply(res, params, reply);
  // Деньги приходят только с первым уведомлением: продления VK не присылает.
  if (record && record.status === 'chargeable') {
    insertCharge(buildSubscriptionChargeEvent(record)).catch(logAnalyticsFailure);
  }
  return res;
}

function buildSubscriptionChargeEvent(record) {
  const orderId = `sub-${record.subscriptionId}`;
  return {
    event: 'iap_purchase_completed',
    user_id: record.userKey,
    session_id: `vk-${orderId}`,
    platform: 'vk',
    props: {
      pack: record.itemId,
      order_id: orderId,
      status: record.status,
      rubies: 0,
      votes: record.price || getSubscription(record.itemId).price,
      test: record.test,
      source: 'vk_callback'
    }
  };
}

export function replyVkPayment(req, res) {
  const params = collectParams(req);
  const secret = process.env.VK_APP_SECRET || process.env.VK_SECRET || '';
  if (isVkSubscriptionNotification(params)) return replyVkSubscription(params, secret, res);
  const payload = handleVkPaymentNotification(params, secret);
  sendVkReply(res, params, payload);
  if (payload.response && isVkChargeNotification(params)) {
    insertCharge(buildChargeAnalyticsEvent(params)).catch(logAnalyticsFailure);
  }
  return res;
}

async function insertCharge(event) {
  if (!event || !pool || !process.env.DATABASE_URL) return;
  const orderId = String(event.props.order_id || '');
  const exists = await pool.query(
    `SELECT 1 FROM analytics_events
     WHERE event = 'iap_purchase_completed'
       AND props->>'order_id' = $1
       AND props->>'source' = 'vk_callback'
       -- Номера тестовых и настоящих заказов могут совпасть.
       AND COALESCE(props->>'test', 'false') = $2
     LIMIT 1`,
    [orderId, String(event.props.test)]
  );
  if (exists.rowCount) return;
  await pool.query(
    `INSERT INTO analytics_events (event, user_id, session_id, platform, props)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [event.event, event.user_id, event.session_id, event.platform, JSON.stringify(event.props)]
  );
}

router.post('/vk', replyVkPayment);
router.get('/vk', replyVkPayment);
router.post('/', replyVkPayment);
router.get('/', replyVkPayment);

export default router;
