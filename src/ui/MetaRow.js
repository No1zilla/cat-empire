/** Нижняя панель: лавка, пропуск, колесо, клад, двор, игры. */
import { Container, Graphics, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { label, icon, card, UI } from './kit.js';
import { vault } from '../game/Vault.js';
import { treasury } from '../game/Treasury.js';

export const META_ROW_H = 60;
export const META_ROW_BOTTOM = 4;

const ITEMS = [
  { id: 'shop', label: 'Лавка', art: 'chest', badge: () => vault.piggyFull },
  { id: 'pass', label: 'Пропуск', art: 'crown', badge: () => vault.claimableCount() > 0 },
  { id: 'wheel', label: 'Колесо', art: 'gift', badge: () => !vault.wheelState().free },
  { id: 'treasury', label: 'Клад', art: 'relics', badge: () => treasury.claimable() > 0 },
  { id: 'social', label: 'Двор', art: 'trophy', badge: () => false },
  { id: 'games', label: 'Игры', art: 'cards', badge: () => false }
];

export class MetaRow extends Container {
  constructor(handlers = {}) {
    super();
    const margin = 8;
    const gap = 6;
    const w = (CONFIG.GAME_WIDTH - margin * 2 - gap * (ITEMS.length - 1)) / ITEMS.length;
    this._badges = [];

    ITEMS.forEach((item, i) => {
      const box = new Container();
      box.position.set(margin + i * (w + gap), 0);
      box.addChild(card(w, META_ROW_H - 4, { dark: true }));

      const pic = icon(item.art, 44);
      pic.position.set(w / 2, 22);
      box.addChild(pic);

      const name = label(item.label, { size: 13, fill: UI.white, outline: 0x2a1250, fit: w - 4 });
      name.anchor.set(0.5, 1);
      name.position.set(w / 2, META_ROW_H - 4);
      box.addChild(name);

      const badge = new Graphics();
      badge.circle(w - 10, 8, 7).fill(UI.pink).stroke({ color: 0xffffff, width: 2 });
      badge.visible = false;
      box.addChild(badge);
      this._badges.push({ badge, check: item.badge });

      box.eventMode = 'static';
      box.cursor = 'pointer';
      box.interactiveChildren = false;
      box.hitArea = new Rectangle(0, 0, w, META_ROW_H - 4);
      box.on('pointertap', (e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (handlers[item.id]) handlers[item.id]();
      });
      this.addChild(box);
    });

    this.refresh();
    this._timer = setInterval(() => this.refresh(), 1000);
  }

  refresh() {
    this._badges.forEach(({ badge, check }) => {
      badge.visible = Boolean(check());
    });
  }

  destroy(options) {
    clearInterval(this._timer);
    super.destroy(options);
  }
}

export default MetaRow;
