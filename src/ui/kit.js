/**
 * Общие детали экранов. Все окна собираются отсюда: деревянная рама, кремовый
 * лист, лента с названием, карточки и кнопки. Тёмный бархат остаётся только у
 * панелей поверх самой игры — card(..., { dark: true }) и label(..., { fill: UI.white }).
 */
import { Container, Graphics, Text, TextStyle, FillGradient, Sprite } from 'pixi.js';
import { CONFIG } from '../config.js';
import { UIUtils } from '../utils/UIUtils.js';
import UIIcons from '../utils/UIIcons.js';
import { shade } from '../utils/PaintedUI.js';
import { artSprite, loadArt, SHOP_ART } from '../utils/art.js';
import { getCatTexture } from '../utils/catTextures.js';

export const PANEL_W = 394;
export const CONTENT_W = 362;
export const UI = {
  text: '#4a2c14',
  dim: '#8b6642',
  gold: '#b8500c',
  income: '#1f8a4c',
  white: '#ffffff',
  sun: '#ffd86b',
  green: 0x2fbf6b,
  blue: 0x3d8bff,
  pink: 0xff5a7d,
  purple: 0x8b5cf6,
  orange: 0xff9f2e,
  grey: 0xb08d68,
  off: 0xc9b493
};
/** Надписи для кремового листа: тень под тёмным текстом выглядит грязью. */
const INK = new Set([UI.text, UI.dim, UI.gold, UI.income]);

export function gradient(top, bottom) {
  const grad = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local' });
  grad.addColorStop(0, top);
  grad.addColorStop(1, bottom);
  return grad;
}

export function label(text, { size = 14, fill = UI.text, weight = '800', wrap = 0, align = 'left', outline = 0, fit = 0 } = {}) {
  const style = {
    fontFamily: CONFIG.FONT_FAMILY,
    fontSize: size,
    fontWeight: weight,
    fill,
    align,
    wordWrap: wrap > 0,
    wordWrapWidth: wrap
  };
  if (outline) style.stroke = { color: outline, width: Math.max(3, size * 0.2), join: 'round' };
  if (!INK.has(fill)) style.dropShadow = { color: '#000000', alpha: 0.4, blur: 1, distance: 1.5, angle: Math.PI / 2 };
  const node = new Text({ text, style: new TextStyle(style) });
  // Длинная подпись ужимается, а не вылезает за край.
  if (fit && node.width > fit) node.scale.set(fit / node.width);
  node.eventMode = 'none';
  return node;
}

/** Кнопка. art — рисованная картинка перед подписью, glyph — имя значка из UIIcons. */
export function button(x, y, w, h, text, color, onTap, { disabled = false, size, art, glyph, pad = 7 } = {}) {
  const btn = UIUtils.createButton(x, y, w, h, text, disabled ? UI.off : color, disabled ? () => {} : onTap);
  const caption = btn.children.find((c) => c instanceof Text);
  if (caption) {
    caption.scale.set(1);
    if (size) caption.style.fontSize = size;
    const side = (size || 15) + 8;
    const mark = art ? artSprite(art, side) : glyph ? UIIcons[glyph](side - 2) : null;
    const room = w - pad * 2 - (mark ? side + 5 : 0);
    if (caption.width > room) caption.scale.set(room / caption.width);
    if (mark) {
      const left = (w - caption.width - side - 5) / 2;
      mark.position.set(art ? left + side / 2 : left + 1, art ? h / 2 : h / 2 - side / 2 + 1);
      caption.position.set(left + side + 5 + caption.width / 2, h / 2);
      btn.addChild(mark);
    }
  }
  if (disabled) btn.cursor = 'default';
  return btn;
}

export function card(w, h, { highlight = false, dark = false, radius = 16 } = {}) {
  const g = new Graphics();
  if (dark) {
    g.roundRect(0, 3, w, h, radius).fill({ color: 0x1a0c33, alpha: 0.4 });
    g.roundRect(0, 0, w, h, radius).fill(highlight ? gradient(0x7a53bd, 0x4f3288) : gradient(0x553f9c, 0x34246b));
    g.roundRect(1, 1, w - 2, h - 2, radius - 1).stroke({ color: 0xf0b843, width: 2, alpha: highlight ? 1 : 0.85 });
    g.roundRect(4, 3.5, w - 8, Math.min(12, h * 0.3), radius - 5).fill({ color: 0xffffff, alpha: 0.1 });
    return g;
  }
  const edge = highlight ? 0xe08a17 : 0xd9b27c;
  g.roundRect(0, 3, w, h, radius).fill(shade(edge, -0.12));
  g.roundRect(0, 0, w, h, radius).fill(edge);
  g.roundRect(2, 2, w - 4, h - 4, radius - 2).fill(highlight ? gradient(0xfff3b8, 0xffcf5e) : gradient(0xffffff, 0xffeccb));
  return g;
}

export function icon(name, size) {
  const holder = new Container();
  const sprite = artSprite(`icon_${name}`, size);
  if (sprite) holder.addChild(sprite);
  else if (name === 'coin') holder.addChild(UIUtils.createCoinIcon(size * 0.32));
  else holder.addChild(UIUtils.createGemIcon(size * 0.28));
  // Картинка товара доехала: меняем только её. Пересборка всего окна съедала нажатие «купить».
  if (!sprite && SHOP_ART.includes(`icon_${name}`)) {
    loadArt([`icon_${name}`]).then(() => {
      const art = !holder.destroyed && artSprite(`icon_${name}`, size);
      if (!art) return;
      holder.removeChildren().forEach((c) => c.destroy({ children: true }));
      holder.addChild(art);
    });
  }
  return holder;
}

/** Котик; закрытый показывается тёмным силуэтом — видно, что впереди кто-то есть. */
export function catPic(level, size, { locked = false } = {}) {
  const texture = getCatTexture(level);
  if (!texture) return null;
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.width = sprite.height = size;
  if (locked) {
    sprite.tint = 0x2a1a4d;
    sprite.alpha = 0.5;
  }
  return sprite;
}

/** Лучи за главной картинкой окна. */
export function rays(radius, color = 0xffb52e, alpha = 0.32, glow = true) {
  const g = new Graphics();
  const step = (Math.PI * 2) / 14;
  for (let i = 0; i < 14; i++) g.moveTo(0, 0).arc(0, 0, radius, i * step, i * step + step / 2).closePath();
  g.fill({ color, alpha });
  for (let i = glow ? 3 : 0; i > 0; i--) g.circle(0, 0, radius * 0.24 * i).fill({ color: 0xffffff, alpha: 0.28 });
  return g;
}

export function progressBar(w, h, share, color = 0x2fbf6b) {
  const g = new Graphics();
  g.roundRect(0, 0, w, h, h / 2).fill(0xcfa771);
  g.roundRect(1.5, 2, w - 3, h - 3, h / 2 - 1.5).fill(0xe9cd9f);
  const part = Math.max(0, Math.min(1, share));
  if (part > 0) {
    const len = Math.max(h - 3, (w - 3) * part);
    g.roundRect(1.5, 1.5, len, h - 3, h / 2 - 1.5).fill(gradient(shade(color, 0.25), shade(color, -0.1)));
    g.roundRect(5, 3, Math.max(0, len - 8), h * 0.25, h * 0.12).fill({ color: 0xffffff, alpha: 0.45 });
  }
  return g;
}

/** Строка товара: картинка, название, пояснение, кнопка справа. */
export function row({ art, title, subtitle, action, highlight = false, h = 66, w = CONTENT_W }) {
  const box = new Container();
  box.addChild(card(w, h, { highlight }));
  const picSize = Math.min(h - 6, 84);
  const left = art ? picSize + 14 : 14;
  if (art) {
    const pic = icon(art, picSize);
    pic.position.set(8 + picSize / 2, h / 2 - 1);
    box.addChild(pic);
  }
  const actionW = action ? action.width || 104 : 0;
  const textW = w - left - actionW - 20;
  const big = h >= 76;
  const name = label(title, { size: big ? 16 : 14, fit: textW, weight: '900' });
  const sub = subtitle ? label(subtitle, { size: big ? 12 : 11, fill: UI.dim, wrap: textW }) : null;
  const total = name.height + (sub ? sub.height + 1 : 0);
  name.position.set(left, (h - total) / 2 - 1);
  box.addChild(name);
  if (sub) {
    sub.position.set(left, name.y + name.height + 1);
    box.addChild(sub);
  }
  if (action) {
    const bh = big ? 44 : 38;
    box.addChild(button(w - actionW - 9, h / 2 - bh / 2 - 1, actionW, bh, action.label, action.color || UI.green, action.onTap, {
      disabled: action.disabled,
      size: 14,
      art: action.art
    }));
  }
  return box;
}

function frameArt(w, h) {
  const g = new Graphics();
  g.roundRect(0, 8, w, h, 30).fill({ color: 0x000000, alpha: 0.35 });
  g.roundRect(0, 0, w, h, 30).fill(0x5e2f10);
  g.roundRect(2, 2, w - 4, h - 6, 28).fill(gradient(0xd58a42, 0xa35f24));
  g.roundRect(8, 8, w - 16, h - 18, 22).fill(0x6f3a14);
  g.roundRect(9.5, 10, w - 19, h - 21, 21).fill(0xf6c451);
  g.roundRect(12, 12.5, w - 24, h - 26, 19).fill(gradient(0xfff8e6, 0xf8e2b8));
  return g;
}

/** Лента с названием окна: хвосты за рамой, полотно поверх. */
function ribbon(title, w) {
  const box = new Container();
  const g = new Graphics();
  [-1, 1].forEach((side) => {
    const x = side * (w / 2 - 12);
    g.poly([x, 10, x + side * 34, 10, x + side * 22, 30, x + side * 34, 50, x, 50]).fill(0x5a2f9e);
    g.poly([x, 50, x + side * 12, 44, x + side * 12, 50]).fill(0x33175e);
  });
  g.roundRect(-w / 2, 3, w, 44, 12).fill({ color: 0x000000, alpha: 0.25 });
  g.roundRect(-w / 2, 0, w, 44, 12).fill(gradient(0xa66bf0, 0x7038c4));
  g.roundRect(-w / 2 + 4, 4, w - 8, 36, 9).stroke({ color: 0xffd86b, width: 1.5, alpha: 0.9 });
  g.roundRect(-w / 2 + 6, 5, w - 12, 13, 7).fill({ color: 0xffffff, alpha: 0.16 });
  box.addChild(g);
  const text = label(title, { size: 21, fill: '#fff3c9', weight: '900', outline: 0x3d1a70, fit: w - 28 });
  text.anchor.set(0.5);
  text.position.set(0, 21);
  box.addChild(text);
  return box;
}

/** Круглая кнопка закрытия с нарисованным крестиком. */
export function closeButton(x, y, onTap) {
  const btn = UIUtils.createButton(x, y, 38, 38, '', UI.pink, onTap);
  btn.label = 'Крестик'; // имя для tests/ui: на кнопке нет текста
  const cross = UIIcons.cross(24);
  cross.position.set(7, 6);
  btn.addChild(cross);
  return btn;
}

export class Panel extends Container {
  /**
   * @param render (content, tabId, panel) => void — нарисовать вкладку. Наследник вместо него
   *   может определить draw(content, tabId) и сам позвать refresh(), когда поля готовы.
   */
  constructor(app, { title, tabs = [], tab, height = 660, render, onClose }) {
    super();
    this.app = app;
    this.tabs = tabs;
    this.tab = tab || (tabs[0] && tabs[0].id);
    this.render_ = render || ((content, tabId) => this.draw(content, tabId));
    this.onClose = onClose || (() => {});
    this.title = title;
    this.eventMode = 'static';
    this.zIndex = 9999990;
    this.panelH = Math.min(height, CONFIG.GAME_HEIGHT - 28);
    if (render) this.refresh();
  }

  refresh() {
    if (this.destroyed) return;
    const first = !this.content;
    this.removeChildren().forEach((c) => c.destroy({ children: true }));
    const W = CONFIG.GAME_WIDTH;
    const H = CONFIG.GAME_HEIGHT;

    const shadeBg = new Graphics();
    shadeBg.rect(0, 0, W, H).fill({ color: 0x1a0b2e, alpha: 0.72 });
    shadeBg.eventMode = 'static';
    ['pointerdown', 'pointerup', 'pointertap'].forEach((name) => shadeBg.on(name, (e) => e.stopPropagation()));
    this.addChild(shadeBg);

    const frame = new Container();
    frame.pivot.set(PANEL_W / 2, this.panelH / 2);
    frame.position.set(W / 2, H / 2 + 5);
    this.addChild(frame);
    frame.addChild(frameArt(PANEL_W, this.panelH));

    const heading = ribbon(this.title, 262);
    heading.position.set(PANEL_W / 2, -12);
    frame.addChild(heading);
    frame.addChild(closeButton(PANEL_W - 42, -8, () => this.close()));

    let top = 48;
    if (this.tabs.length > 1) {
      const gap = 5;
      const w = (CONTENT_W - gap * (this.tabs.length - 1)) / this.tabs.length;
      const buttons = this.tabs.map((t, i) => this._tabButton(t, 16 + i * (w + gap), top, w));
      frame.addChild(...buttons);
      // Все вкладки одним кеглем: по самой длинной.
      const captions = buttons.map((b) => b.children.find((c) => c instanceof Text));
      const scale = Math.min(...captions.map((c) => c.scale.x));
      captions.forEach((c) => c.scale.set(scale));
      top += 46;
    }

    this.content = new Container();
    this.content.position.set((PANEL_W - CONTENT_W) / 2, top);
    frame.addChild(this.content);
    this.contentH = this.panelH - top - 24;
    this.render_(this.content, this.tab, this);
    if (first) this._popIn(frame);
  }

  _tabButton(t, x, y, w) {
    const active = t.id === this.tab;
    return button(x, y, w, 38, t.label, active ? UI.purple : UI.grey, () => {
      if (active) return;
      this.tab = t.id;
      this.refresh();
    }, { size: this.tabs.length > 4 ? 13 : 15, pad: 5 });
  }

  _popIn(frame) {
    if (typeof requestAnimationFrame !== 'function') return;
    const started = performance.now();
    const step = () => {
      if (frame.destroyed) return;
      const p = Math.min(1, (performance.now() - started) / 220);
      // Лёгкий перелёт: окно «встаёт» на место, а не просто появляется.
      frame.scale.set(1 + 0.12 * (p - 1) + 0.05 * Math.sin(p * Math.PI));
      if (p < 1) requestAnimationFrame(step);
      else frame.scale.set(1);
    };
    step();
  }

  toast(text) {
    UIUtils.showToast(this.app.stage, text);
  }

  close() {
    if (this.destroyed) return;
    this.onClose();
    if (this.parent) this.parent.removeChild(this);
    this.destroy({ children: true });
  }
}

export function openPanel(app, options) {
  const panel = new Panel(app, options);
  app.stage.sortableChildren = true;
  app.stage.addChild(panel);
  return panel;
}

/** Поставить узел по центру листа. */
export function centered(content, node, y) {
  node.anchor?.set(0.5, 0);
  node.position.set(CONTENT_W / 2, y);
  content.addChild(node);
  return node;
}
