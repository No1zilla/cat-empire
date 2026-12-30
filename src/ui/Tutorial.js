import { Container, Graphics } from 'pixi.js';
import { CONFIG } from '../config.js';
import { eventBus } from '../utils/EventBus.js';
import { getTutorialTargets } from '../game/firstSession.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { label, card, closeButton, UI } from './kit.js';
import { artSprite } from '../utils/art.js';
import UIIcons from '../utils/UIIcons.js';

/**
 * Первый запуск: дыра над двумя котами, клики проходят на поле.
 * Слияние закрывает туториал — окно нового кота и есть награда.
 */
export class Tutorial extends Container {
  constructor(app, onComplete) {
    super();
    this.app = app;
    this.onComplete = onComplete || (() => {});
    this._handRaf = null;
    this._done = false;
    this._startedAt = Date.now();
    this._onMerge = () => this._complete('merge');
    this.eventMode = 'passive';
    try {
      this._draw();
    } catch (e) {
      console.warn('Tutorial draw skipped:', e);
    }
    eventBus.on('CATS_MERGED', this._onMerge);
    try { eventTracker.trackTutorialStarted(); } catch (e) {}
  }

  _draw() {
    this.removeChildren();
    const W = CONFIG.GAME_WIDTH;
    const H = CONFIG.GAME_HEIGHT;
    const hole = getTutorialTargets().slots;
    const pad = 6;
    const hx = hole.x - pad;
    const hy = hole.y - pad;
    const hw = hole.w + pad * 2;
    const hh = hole.h + pad * 2;

    this._addShade(0, 0, W, hy);
    this._addShade(0, hy + hh, W, Math.max(0, H - (hy + hh)));
    this._addShade(0, hy, hx, hh);
    this._addShade(hx + hw, hy, Math.max(0, W - (hx + hw)), hh);

    const spotlight = new Graphics();
    spotlight.roundRect(hx, hy, hw, hh, 14);
    spotlight.fill({ color: 0xffffff, alpha: 0.12 });
    spotlight.stroke({ color: 0xffd700, width: 2.5, alpha: 0.95 });
    spotlight.eventMode = 'none';
    this.addChild(spotlight);

    const cardY = 262;
    const cardH = 132;
    const plate = card(350, cardH, { highlight: true });
    plate.position.set(30, cardY);
    plate.eventMode = 'static';
    this.addChild(plate);

    const title = label('Сдвинь двух котиков', { size: 23, fill: UI.gold, weight: '900' });
    title.anchor.set(0.5, 0);
    title.position.set(W / 2, cardY + 20);
    this.addChild(title);

    const desc = label('Возьми одного и положи на такого же.\nПолучится котик покруче!', { size: 16, align: 'center' });
    desc.anchor.set(0.5, 0);
    desc.position.set(W / 2, cardY + 58);
    this.addChild(desc);

    this.addChild(closeButton(354, cardY - 14, () => this._complete('skip')));

    const hand = artSprite('icon_paw', 58) || UIIcons.paw(40);
    hand.eventMode = 'none';
    this.addChild(hand);

    const startX = hx + 28;
    const endX = hx + hw - 28;
    const handY = hy + hh / 2;
    const period = 1200;
    const handStart = performance.now();
    const animHand = (now) => {
      if (hand.destroyed) return;
      const t = ((now - handStart) % period) / period;
      const ease = Math.sin(t * Math.PI);
      hand.x = startX + (endX - startX) * ease;
      hand.y = handY + 20;
      this._handRaf = requestAnimationFrame(animHand);
    };
    this._handRaf = requestAnimationFrame(animHand);
  }

  _addShade(x, y, w, h) {
    if (w <= 0 || h <= 0) return;
    const shade = new Graphics();
    shade.rect(x, y, w, h);
    shade.fill({ color: 0x000000, alpha: 0.75 });
    shade.eventMode = 'static';
    shade.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(shade);
  }

  _complete(reason = 'merge') {
    if (this._done) return;
    this._done = true;
    if (this._handRaf) {
      cancelAnimationFrame(this._handRaf);
      this._handRaf = null;
    }
    eventBus.off('CATS_MERGED', this._onMerge);
    const elapsedMs = Date.now() - (this._startedAt || Date.now());
    try {
      if (reason === 'skip') {
        eventTracker.trackTutorialSkipped(elapsedMs);
      } else {
        eventTracker.trackTutorialCompleted(elapsedMs);
      }
    } catch (e) {}
    try {
      localStorage.setItem('cat_empire_tutorial_done', '1');
      // Исход нужен потом для first_merge: скипнувшие и прошедшие — разные когорты
      localStorage.setItem('cat_empire_tutorial_outcome', reason === 'skip' ? 'skip' : 'merge');
    } catch (e) {}
    const done = this.onComplete;
    this.onComplete = () => {};
    if (typeof done === 'function') done();
    if (this.parent) this.parent.removeChild(this);
    this.destroy({ children: true });
  }
}

export default Tutorial;
