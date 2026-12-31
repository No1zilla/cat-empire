/** Гонка косынки вдвоём. Защита та же, что у durak.js: только проверенный игрок, гости не играют. */
import { Router } from 'express';
import pool from '../db.js';
import playerAuth, { requirePlayer } from '../middleware/playerAuth.js';
import { playerKey } from '../utils/playerKey.js';
import { GUEST_VK_ID } from '../middleware/vkAuth.js';
import { createKlondikeService } from '../services/klondikeService.js';
import { createKlondikeDealer } from '../services/klondikeDealer.js';
import { durakProfile } from '../services/durakProfile.js';

const router = Router();
const service = createKlondikeService({ dealer: createKlondikeDealer() });

function handle(run) {
  return async (req, res) => {
    try {
      const key = playerKey(req.player || {});
      if (!key || key === String(GUEST_VK_ID)) return res.status(401).json({ ok: false, reason: 'guest' });
      return res.json(await run(key, req.body || {}));
    } catch (e) {
      console.error('klondike error:', req.path, e && e.message);
      return res.status(500).json({ ok: false, reason: 'internal' });
    }
  };
}

const profile = (key) => durakProfile(process.env.DATABASE_URL ? pool : null, key);

router.use(playerAuth, requirePlayer);
router.get('/state', handle((key) => service.state(key)));
router.post('/quick', handle(async (key) => service.quick(key, await profile(key))));
router.post('/move', handle((key, body) => service.move(key, body)));
router.post('/say', handle((key, body) => service.say(key, body)));
router.post('/leave', handle((key, body) => service.leave(key, body)));
router.post('/claim', handle((key, body) => service.claim(key, body)));

export default router;
