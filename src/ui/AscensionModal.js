import { Container, Graphics } from 'pixi.js';
import { CONFIG } from '../config.js';
import { eventBus } from '../utils/EventBus.js';
import { button, catPic, label, rays, UI } from './kit.js';

/** Вершина мира: пятнадцатый уровень, Кото-Бог и дорога на следующую землю. */
export class AscensionModal extends Container {
  constructor(app, { onFly, onStay } = {}) {
    super();
    this.app = app;
    this.onFly = onFly || (() => {});
    this.onStay = onStay || (() => {});
    this.eventMode = 'static';
    this.zIndex = 999999;
    this._particles = [];
    this._raf = null;
    this._draw();
    this._burst();
  }

  _draw() {
    const W = CONFIG.GAME_WIDTH;
    const H = CONFIG.GAME_HEIGHT;
    const heroY = H / 2 - 70;
    this._heroY = heroY;

    const overlay = new Graphics();
    overlay.rect(0, 0, W, H).fill({ color: 0x1a0b2e, alpha: 0.9 });
    overlay.eventMode = 'static';
    overlay.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(overlay);

    this._rays = new Container();
    this._rays.position.set(W / 2, heroY);
    this._rays.addChild(rays(Math.max(W, H) * 0.75, 0xffb52e, 0.35, false), rays(180, 0xffe27a, 0.4));
    this._fxLayer = new Container();
    this.addChild(this._rays, this._fxLayer);

    const middle = (node, y) => {
      node.anchor.set(0.5);
      node.position.set(W / 2, y);
      this.addChild(node);
    };
    middle(label('КОТО-БОГ ПРОБУДИЛСЯ!', { size: 32, fill: '#ffe27a', weight: '900', outline: 0x5a1d8c, fit: W - 24 }), heroY - 200);
    const cat = catPic(15, 300);
    if (cat) middle(cat, heroY);
    middle(label('Империя покорила небеса. +50 рубинов!\nОткрыта дорога на Землю дюн.', {
      size: 17, fill: UI.white, weight: '900', outline: 0x2a1250, align: 'center'
    }), heroY + 188);
    this.addChild(button(W / 2 - 145, heroY + 232, 290, 62, 'Лететь в дюны', UI.green, () => this._fly(), { size: 23 }));
    this.addChild(button(W / 2 - 80, heroY + 306, 160, 42, 'Позже', UI.grey, () => this._stay()));
  }

  _burst() {
    const W = CONFIG.GAME_WIDTH;
    const colors = [0xFFD15C, 0xFF6B6B, 0xA55EEA, 0x2ecc71, 0x00f2fe];
    for (let i = 0; i < 42; i++) {
      const p = new Graphics();
      const size = 3 + Math.random() * 5;
      if (i % 2 === 0) p.star(0, 0, 4, size, size * 0.45);
      else p.circle(0, 0, size);
      p.fill(colors[i % colors.length]);
      p.position.set(W / 2, this._heroY);
      this._fxLayer.addChild(p);
      this._particles.push({
        g: p,
        vx: (Math.random() - 0.5) * 8,
        vy: -Math.random() * 7 - 2,
        life: 1
      });
    }

    const tick = () => {
      if (this.destroyed) return;
      this._rays.rotation += 0.005;
      this._particles.forEach((p) => {
        p.vy += 0.18;
        p.g.x += p.vx;
        p.g.y += p.vy;
        p.life -= 0.012;
        p.g.alpha = Math.max(0, p.life);
        p.g.rotation += 0.08;
      });
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
    eventBus.emit('NEW_CAT_UNLOCKED', { level: 15 });
  }

  _fly() {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (typeof this.onFly === 'function') this.onFly();
    if (this.parent) this.parent.removeChild(this);
    this.destroy({ children: true });
  }

  _stay() {
    if (this._raf) cancelAnimationFrame(this._raf);
    if (typeof this.onStay === 'function') this.onStay();
    if (this.parent) this.parent.removeChild(this);
    this.destroy({ children: true });
  }
}

export default AscensionModal;
