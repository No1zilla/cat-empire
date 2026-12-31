/** Связка «Царского клада» с игрой: считает действия игрока и показывает находки. */
import { Container, Graphics } from 'pixi.js';
import { CONFIG } from '../config.js';
import { label, rays, gradient, UI } from './kit.js';
import { TreasuryModal, relicPic } from './TreasuryModal.js';
import { treasury } from '../game/Treasury.js';
import { RELICS, RELIC_ART } from '../config/treasury.js';
import { loadArt } from '../utils/art.js';
import { eventBus } from '../utils/EventBus.js';
import { eventTracker } from '../analytics/EventTracker.js';

const BANNER_W = 316;
const BANNER_H = 82;
let banner = null;

/** Находка сверху экрана: пальцу не мешает и сама уходит. */
export function showRelicFound(stage, i) {
  if (banner && !banner.destroyed) banner.destroy({ children: true });
  const box = new Container();
  box.eventMode = 'none';
  box.zIndex = 99999998;
  box.position.set((CONFIG.GAME_WIDTH - BANNER_W) / 2, 62);

  const g = new Graphics();
  g.roundRect(0, 5, BANNER_W, BANNER_H, 24).fill({ color: 0x000000, alpha: 0.3 });
  g.roundRect(0, 0, BANNER_W, BANNER_H, 24).fill(0xf0b843);
  g.roundRect(3, 3, BANNER_W - 6, BANNER_H - 6, 21).fill(gradient(0x7a53bd, 0x3b2274));
  box.addChild(g);
  const glow = rays(37, 0xffd86b, 0.45);
  glow.position.set(46, BANNER_H / 2);
  const pic = relicPic(i, 70);
  pic.position.set(46, BANNER_H / 2);
  box.addChild(glow, pic);
  const head = label(treasury.readySets() ? 'Набор собран! Забери награду' : 'Новая реликвия!', { size: 13, fill: UI.sun, weight: '900', fit: BANNER_W - 100 });
  head.position.set(92, 17);
  const name = label(RELICS[i].name, { size: 19, fill: UI.white, weight: '900', fit: BANNER_W - 100 });
  name.position.set(92, 39);
  box.addChild(head, name);

  stage.sortableChildren = true;
  stage.addChild(box);
  banner = box;
  setTimeout(() => {
    if (!box.destroyed) box.destroy({ children: true });
  }, 3200);
}

export function openTreasury(game, tab) {
  const start = tab || (!treasury.readySteps() && treasury.readySets() ? 'relics' : 'week');
  eventTracker.track('treasury_opened', { tab: start });
  const modal = new TreasuryModal(game.app, game, start, () => game._refreshAfterPurchase());
  game.app.stage.addChild(modal);
}

let installed = null;

export function installTreasury(game) {
  const first = !installed;
  installed = game;
  loadArt(RELIC_ART);
  treasury.pull().then(() => installed._applyIncomeBuffs()).catch(() => {});
  if (!first) return;

  eventBus.on('CATS_MERGED', () => {
    treasury.progress('merges', 1);
    const found = treasury.rollDrop();
    if (found === null) return;
    installed._applyIncomeBuffs();
    showRelicFound(installed.app.stage, found);
    eventBus.emit('REWARD_CLAIMED', { relic: found });
    eventTracker.track('relic_found', { relic: found });
  });
  eventBus.on('CAT_SPAWNED', (data = {}) => {
    if (!data.reward) treasury.progress('buys', data.fill ? data.count : 1);
  });
  eventBus.on('MINIGAME_WIN', () => treasury.progress('cards', 1));
  eventBus.on('WHEEL_SPIN', () => treasury.progress('wheel', 1));
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && treasury._timer) treasury.push().catch(() => {});
    });
  }
}
