import { Router } from 'express';
import pool from '../db.js';
import playerAuth, { requirePlayer } from '../middleware/playerAuth.js';
import { playerKey } from '../utils/playerKey.js';
import { GUEST_VK_ID } from '../middleware/vkAuth.js';
import { createSocialService } from '../services/socialService.js';
import { createSocialRepo } from '../services/socialRepo.js';
import { missionIds, reportMissions } from '../services/missions.js';
import { createKlondikeCupService } from '../services/klondikeCupService.js';
import { createKlondikeCupRepo } from '../services/klondikeCupRepo.js';

const router = Router();
const service = createSocialService(createSocialRepo(pool));
const cup = createKlondikeCupService(createKlondikeCupRepo(pool));

/** Гость без идентификатора не участвует: иначе все такие игроки слились бы в одного. */
function handle(run) {
  return async (req, res) => {
    try {
      if (!pool || !process.env.DATABASE_URL) return res.status(503).json({ ok: false, reason: 'no_db' });
      const key = playerKey(req.player || {});
      if (!key || key === String(GUEST_VK_ID)) return res.status(401).json({ ok: false, reason: 'guest' });
      return res.json(await run(key, req));
    } catch (e) {
      console.error('social error:', req.path, e && e.message);
      return res.status(500).json({ ok: false, reason: 'internal' });
    }
  };
}

router.use(playerAuth, requirePlayer);
router.get('/state', handle((key) => service.state(key)));
router.get('/empire', handle((key, req) => service.empire(key, String(req.query.id || ''))));
router.post('/score', handle((key, req) => service.submitScore(key, req.body || {})));
router.post('/pride/create', handle((key, req) => service.createPride(key, req.body || {})));
router.post('/pride/join', handle((key, req) => service.joinPride(key, req.body || {})));
router.post('/pride/leave', handle((key) => service.leavePride(key)));
router.post('/gift', handle((key, req) => service.sendGift(key, req.body || {})));
router.post('/friends/gift', handle((key, req) => service.sendFriendGifts(key, req.body || {})));
router.post('/chat', handle((key, req) => service.say(key, req.body || {})));
router.post('/reminders', handle((key, req) => service.reminders(key, req.body || {})));
router.post('/missions', handle((key, req) => reportMissions(key, req.body?.ids, {
  serviceKey: process.env.VK_SERVICE_KEY,
  ids: missionIds(process.env.VK_MISSIONS)
})));
router.post('/gifts/claim', handle((key) => service.claimGifts(key)));
router.post('/reward/claim', handle((key) => service.claimReward(key)));
router.get('/klondike/state', handle((key) => cup.state(key)));
router.post('/klondike/score', handle((key, req) => cup.submitScore(key, req.body || {})));
router.post('/klondike/claim', handle((key) => cup.claim(key)));

export default router;
