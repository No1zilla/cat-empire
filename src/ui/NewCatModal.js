import { Container, Graphics, Sprite } from 'pixi.js';
import { CONFIG } from '../config.js';
import { getCatTexture } from '../utils/catTextures.js';
import { getCatData } from '../utils/catVisuals.js';
import { UIUtils } from '../utils/UIUtils.js';
import { label, button, rays, UI } from './kit.js';
import { drawStars } from './CatDetailModal.js';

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

    // Без рамки: лучи на весь экран и котик крупно — это главный момент игры.
    const heroY = H / 2 - 50;
    this._raysContainer = new Container();
    this._raysContainer.position.set(W / 2, heroY);
    const accent = Number(String(catData.color || '#ffd700').replace('#', '0x'));
    this._raysContainer.addChild(rays(Math.max(W, H) * 0.75, accent, 0.45, false), rays(190, 0xffe27a, 0.35));
    for (let i = 0; i < 20; i++) {
      const spark = new Graphics();
      const radius = 125 + (i % 4) * 24;
      spark.star(Math.cos(i * 2.4) * radius, Math.sin(i * 2.4) * radius, 4, 5 + (i % 3) * 3, 2)
        .fill({ color: 0xfff3c4, alpha: 0.95 });
      this._raysContainer.addChild(spark);
    }
    this.addChild(this._raysContainer);

    const middle = (node, y) => {
      node.anchor.set(0.5);
      node.position.set(W / 2, y);
      this.addChild(node);
      return node;
    };
    middle(label('НОВЫЙ КОТИК!', { size: 38, fill: '#ffe27a', weight: '900', outline: 0x5a1d8c }), heroY - 210);

    const texture = getCatTexture(this.level);
    if (texture) {
      const sprite = middle(new Sprite(texture), heroY);
      sprite.width = sprite.height = 300;
    }

    drawStars(this.level, 32).forEach((s, i) => {
      s.position.set(W / 2 - 54 + i * 38, heroY + 152);
      this.addChild(s);
    });
    middle(label(catData.name, { size: 30, weight: '900', fill: UI.white, outline: 0x2a1250, fit: W - 30 }), heroY + 208);
    middle(label(`Уровень ${this.level} · +${UIUtils.formatNumber(catData.income)} в секунду`, {
      size: 16, fill: '#a8ffc6', outline: 0x14401f
    }), heroY + 240);

    const text = this.rewardGems > 0 ? `Забрать +${this.rewardGems}` : 'Забрать';
    this.addChild(button(W / 2 - 125, heroY + 264, 250, 62, text, UI.green, () => this._close(), {
      size: 24, art: this.rewardGems > 0 ? 'icon_ruby' : undefined
    }));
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
