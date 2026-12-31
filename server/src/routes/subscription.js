/** Что у игрока с подпиской. Только по проверенной подписи: ответ открывает платные блага. */
import { Router } from 'express';
import pool from '../db.js';
import playerAuth, { requireVerifiedPlayer } from '../middleware/playerAuth.js';
import { playerKey } from '../utils/playerKey.js';
import { subscriptionStatus } from '../utils/vkSubscriptions.js';
import { createSubscriptionRepo } from '../services/subscriptionRepo.js';

const router = Router();
const repo = createSubscriptionRepo(pool);

router.get('/', playerAuth, requireVerifiedPlayer, async (req, res) => {
  try {
    const subs = await repo.listByUser(playerKey(req.player));
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, ...subscriptionStatus(subs) });
  } catch (e) {
    console.error('subscription error:', e && e.message);
    return res.status(503).json({ ok: false, reason: 'no_db' });
  }
});

export default router;
