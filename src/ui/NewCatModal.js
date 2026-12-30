import { Container, Graphics, Text, TextStyle, Sprite } from 'pixi.js';
import { CONFIG } from '../config.js';
import { getCatTexture } from '../utils/catTextures.js';
import { getCatData } from '../utils/catVisuals.js';
import { UIUtils } from '../utils/UIUtils.js';
import { label, button, card, icon, UI } from './kit.js';

/**
 * TASK-015: Модальное окно открытия нового котика (вспышка, лучи и пружинящая анимация)
 */
export class NewCatModal extends Container {
  constructor(app, level, rewardGems = 5, onClose) {
    super();
    this.app = app;
    this.level = level;
    this.rewardGems = rewardGems;
    this.onClose = onClose || (() => {});
    this._raysContainer = null;
    this._rafId = null;

    this.zIndex = 99999;
    this.eventMode = 'static';
    this._draw();
    this._startRayRotation();
    this._playPopInAnimation();
  }

  _playPopInAnimation() {
    this.scale.set(0.75);
    this.alpha = 0.5;
    const startAnim = performance.now();
    const popIn = () => {
      if (this.destroyed) return;
      const elapsed = performance.now() - startAnim;
      if (elapsed < 180) {
        const p = elapsed / 180;
        this.scale.set(0.75 + p * 0.3);
        this.alpha = 0.5 + p * 0.5;
      } else if (elapsed < 300) {
        const p = (elapsed - 180) / 120;
        this.scale.set(1.05 - p * 0.05);
        this.alpha = 1.0;
      } else {
        this.scale.set(1.0);
        this.alpha = 1.0;
        return;
      }
      requestAnimationFrame(popIn);
    };
    requestAnimationFrame(popIn);
  }

  _draw() {
    const W = CONFIG.GAME_WIDTH;
    const H = CONFIG.GAME_HEIGHT;
    const catData = getCatData(this.level);

    // 1. Оверлей
    const overlay = new Graphics();
    overlay.rect(0, 0, W, H);
    overlay.fill({ color: 0x07040d, alpha: 0.86 });
    overlay.eventMode = 'static';
    const stopEvt = (e) => { if (e && typeof e.stopPropagation === 'function') e.stopPropagation(); };
    overlay.on('pointerdown', stopEvt);
    overlay.on('pointerup', stopEvt);
    overlay.on('pointertap', stopEvt);
    overlay.on('tap', stopEvt);
    overlay.on('click', stopEvt);
    overlay.on('touchstart', stopEvt);
    this.addChild(overlay);

    const cardW = 340;
    const cardH = 470;
    const cardX = (W - cardW) / 2;
    const cardY = (H - cardH) / 2;
    const heroY = cardY + 170;
    const accent = catData.color || 0xffd700;

    // 2. Карточка
    const panel = card(cardW, cardH, { highlight: true });
    panel.position.set(cardX, cardY);
    this.addChild(panel);

    // 3. Лучи и сияние за котом — в пределах карточки
    this._raysContainer = new Container();
    this._raysContainer.position.set(W / 2, heroY);
    const rayCount = 14;
    const rayAngle = (Math.PI * 2) / rayCount;
    for (let i = 0; i < rayCount; i++) {
      const ray = new Graphics();
      ray.moveTo(0, 0)
        .arc(0, 0, 150, i * rayAngle - rayAngle / 4, i * rayAngle + rayAngle / 4)
        .closePath()
        .fill({ color: 0xffe9a8, alpha: 0.16 });
      this._raysContainer.addChild(ray);
    }
    for (let ring = 0; ring < 5; ring++) {
      const glow = new Graphics();
      glow.circle(0, 0, 130 - ring * 20).fill({ color: ring > 2 ? 0xffffff : accent, alpha: 0.1 });
      this._raysContainer.addChild(glow);
    }
    for (let i = 0; i < 16; i++) {
      const spark = new Graphics();
      const radius = 100 + (i % 4) * 16;
      spark.star(Math.cos(i * 2.4) * radius, Math.sin(i * 2.4) * radius, 4, 3 + (i % 3) * 2, 1.5)
        .fill({ color: 0xfff3c4, alpha: 0.9 });
      this._raysContainer.addChild(spark);
    }
    this.addChild(this._raysContainer);

    const title = label('НОВЫЙ КОТИК!', { size: 27, fill: UI.gold, weight: '900' });
    title.anchor.set(0.5, 0);
    title.position.set(W / 2, cardY + 14);
    this.addChild(title);

    // 4. Котик крупно
    const texture = getCatTexture(this.level);
    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = 220;
      sprite.position.set(W / 2, heroY);
      this.addChild(sprite);
    } else {
      const emoji = new Text({ text: catData.emoji, style: new TextStyle({ fontSize: 110 }) });
      emoji.anchor.set(0.5);
      emoji.position.set(W / 2, heroY);
      this.addChild(emoji);
    }

    const name = label(catData.name, { size: 22, weight: '900' });
    name.anchor.set(0.5, 0);
    name.position.set(W / 2, cardY + 298);
    this.addChild(name);

    const stats = label(`Уровень ${this.level} · доход +${catData.income}/сек`, { size: 14, fill: '#6dffa0' });
    stats.anchor.set(0.5, 0);
    stats.position.set(W / 2, cardY + 330);
    this.addChild(stats);

    if (this.rewardGems > 0) {
      const reward = label(`+${UIUtils.formatRubies(this.rewardGems)}`, { size: 18, fill: UI.gold });
      reward.anchor.set(0.5);
      reward.position.set(W / 2 + 16, cardY + 372);
      this.addChild(reward);
      const gem = icon('ruby', 34);
      gem.position.set(W / 2 + 16 - reward.width / 2 - 20, cardY + 372);
      this.addChild(gem);
    }

    this.addChild(button(W / 2 - 110, cardY + cardH - 66, 220, 52, 'Забрать', UI.green, () => this._close(), { size: 20 }));
    this.addChild(button(cardX + cardW - 46, cardY + 10, 36, 36, '✕', UI.pink, () => this._close(), { size: 15 }));
  }

  _startRayRotation() {
    const rotate = () => {
      if (this._raysContainer && !this.destroyed) {
        this._raysContainer.rotation += 0.006;
        this._rafId = requestAnimationFrame(rotate);
      }
    };
    this._rafId = requestAnimationFrame(rotate);
  }

  _close() {
    if (this.destroyed) return;
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (typeof this.onClose === 'function') {
      this.onClose();
    }
    this.destroy({ children: true });
  }
}

export default NewCatModal;
