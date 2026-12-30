/** Общие детали экранов: панель с вкладками, карточки, строки с кнопкой. */
import { Container, Graphics, Text, TextStyle, FillGradient } from 'pixi.js';
import { CONFIG } from '../config.js';
import { UIUtils } from '../utils/UIUtils.js';
import { artSprite } from '../utils/art.js';

export const PANEL_W = 394;
export const CONTENT_W = 368;
export const UI = {
  gold: '#ffd86b',
  text: '#ffffff',
  dim: '#c9bdf0',
  green: 0x2fbf6b,
  blue: 0x3d8bff,
  pink: 0xff5a7d,
  purple: 0x8b5cf6,
  orange: 0xff9f2e,
  grey: 0x5b5478
};

export function label(text, { size = 14, fill = UI.text, weight = '700', wrap = 0, align = 'left' } = {}) {
  const node = new Text({
    text,
    style: new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY,
      fontSize: size,
      fontWeight: weight,
      fill,
      align,
      wordWrap: wrap > 0,
      wordWrapWidth: wrap,
      dropShadow: { color: '#000000', alpha: 0.45, blur: 2, distance: 1 }
    })
  });
  node.eventMode = 'none';
  return node;
}

export function button(x, y, w, h, text, color, onTap, { disabled = false, size } = {}) {
  const btn = UIUtils.createButton(x, y, w, h, text, disabled ? UI.grey : color, disabled ? () => {} : onTap);
  const caption = btn.children.find((c) => c instanceof Text);
  if (caption) {
    if (size) caption.style.fontSize = size;
    // Длинная подпись ужимается, а не вылезает за кнопку.
    if (caption.width > w - 12) caption.scale.set((w - 12) / caption.width);
  }
  if (disabled) {
    btn.alpha = 0.75;
    btn.cursor = 'default';
  }
  return btn;
}

export function card(w, h, { highlight = false } = {}) {
  const g = new Graphics();
  g.roundRect(0, 3, w, h, 16).fill({ color: 0x000000, alpha: 0.3 });
  const grad = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local' });
  grad.addColorStop(0, highlight ? 0x6d4aa8 : 0x3f3175);
  grad.addColorStop(1, highlight ? 0x4a2f7d : 0x2b2155);
  g.roundRect(0, 0, w, h, 16).fill(grad);
  g.roundRect(0.75, 0.75, w - 1.5, h - 1.5, 15.25)
    .stroke({ color: highlight ? 0xffd86b : 0x8d7ad1, width: highlight ? 2 : 1, alpha: highlight ? 1 : 0.55 });
  return g;
}

export function icon(name, size) {
  const holder = new Container();
  const sprite = artSprite(`icon_${name}`, size);
  if (sprite) holder.addChild(sprite);
  else if (name === 'coin') holder.addChild(UIUtils.createCoinIcon(size * 0.32));
  else holder.addChild(UIUtils.createGemIcon(size * 0.28));
  return holder;
}

/** Строка товара: картинка, название, пояснение, кнопка справа. */
export function row({ art, title, subtitle, action, highlight = false, h = 66, w = CONTENT_W }) {
  const box = new Container();
  box.addChild(card(w, h, { highlight }));
  const left = art ? 62 : 14;
  if (art) {
    const pic = icon(art, h - 14);
    pic.position.set(32, h / 2);
    box.addChild(pic);
  }
  const actionW = action ? action.width || 104 : 0;
  const textW = w - left - actionW - 18;
  const name = label(title, { size: 14 });
  if (name.width > textW) name.scale.set(textW / name.width);
  name.position.set(left, subtitle ? 9 : h / 2 - 9);
  box.addChild(name);
  if (subtitle) {
    const sub = label(subtitle, { size: 11, fill: UI.dim, weight: '600', wrap: textW });
    sub.position.set(left, 29);
    box.addChild(sub);
  }
  if (action) {
    box.addChild(button(w - actionW - 10, h / 2 - 20, actionW, 38, action.label, action.color || UI.green, action.onTap, {
      disabled: action.disabled,
      size: 13
    }));
  }
  return box;
}

export class Panel extends Container {
  /**
   * @param render (content, tabId, panel) => void — нарисовать вкладку.
   */
  constructor(app, { title, tabs = [], tab, height = 660, render, onClose }) {
    super();
    this.app = app;
    this.tabs = tabs;
    this.tab = tab || (tabs[0] && tabs[0].id);
    this.render_ = render;
    this.onClose = onClose || (() => {});
    this.title = title;
    this.eventMode = 'static';
    this.zIndex = 9999990;
    this.panelH = Math.min(height, CONFIG.GAME_HEIGHT - 20);
    this.refresh();
  }

  refresh() {
    if (this.destroyed) return;
    this.removeChildren().forEach((c) => c.destroy({ children: true }));
    const W = CONFIG.GAME_WIDTH;
    const H = CONFIG.GAME_HEIGHT;

    const shade = new Graphics();
    shade.rect(0, 0, W, H).fill({ color: 0x0a0618, alpha: 0.82 });
    shade.eventMode = 'static';
    shade.on('pointerdown', (e) => e.stopPropagation());
    this.addChild(shade);

    const frame = new Container();
    frame.position.set((W - PANEL_W) / 2, (H - this.panelH) / 2);
    this.addChild(frame);

    const bg = new Graphics();
    const grad = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local' });
    grad.addColorStop(0, 0x2f2366);
    grad.addColorStop(1, 0x171034);
    bg.roundRect(0, 6, PANEL_W, this.panelH, 26).fill({ color: 0x000000, alpha: 0.4 });
    bg.roundRect(0, 0, PANEL_W, this.panelH, 26).fill(0xd99a2b);
    bg.roundRect(3, 3, PANEL_W - 6, this.panelH - 6, 23).fill(grad);
    bg.roundRect(3.5, 3.5, PANEL_W - 7, this.panelH - 7, 22.5).stroke({ color: 0xffe7a3, width: 1.5, alpha: 0.7 });
    frame.addChild(bg);

    const heading = label(this.title, { size: 21, fill: UI.gold });
    heading.anchor.set(0.5);
    heading.position.set(PANEL_W / 2, 31);
    frame.addChild(heading);

    frame.addChild(button(PANEL_W - 48, 12, 36, 36, '✕', UI.pink, () => this.close(), { size: 16 }));

    let top = 58;
    if (this.tabs.length > 1) {
      const gap = 4;
      const w = (CONTENT_W - gap * (this.tabs.length - 1)) / this.tabs.length;
      this.tabs.forEach((t, i) => {
        const active = t.id === this.tab;
        frame.addChild(button(13 + i * (w + gap), top, w, 34, t.label, active ? UI.orange : UI.grey, () => {
          this.tab = t.id;
          this.refresh();
        }, { size: 12 }));
      });
      top += 46;
    }

    this.content = new Container();
    this.content.position.set(13, top);
    frame.addChild(this.content);
    this.contentH = this.panelH - top - 12;
    this.render_(this.content, this.tab, this);
  }

  toast(text) {
    UIUtils.showToast(this.app.stage, text);
  }

  close() {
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
