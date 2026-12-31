/** Нижняя панель: лавка, пропуск, колесо, клад, двор, игры. */
import { Container, Graphics, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { label, icon, card, UI } from './kit.js';
import { vault } from '../game/Vault.js';
import { treasury } from '../game/Treasury.js';

export const META_ROW_H = 60;
export const META_ROW_BOTTOM = 4;

// Точка горит только одна, иначе ни одна не заметна. rank — очередь: сперва то, что
// сгорит раньше (колесо — в полночь, клад — с неделей, пропуск — с сезоном), копилка
// платная и потому последняя. Разобрал одно — зажигается следующее.
const ITEMS = [
  { id: 'shop', label: 'Лавка', art: 'chest', badge: () => vault.piggyFull, rank: 4 },
  { id: 'pass', label: 'Пропуск', art: 'crown', badge: () => vault.claimableCount() > 0, rank: 3 },
  { id: 'wheel', label: 'Колесо', art: 'gift', badge: () => !vault.wheelState().free, rank: 1 },
  { id: 'treasury', label: 'Клад', art: 'relics', badge: () => treasury.claimable() > 0, rank: 2 },
  { id: 'social', label: 'Двор', art: 'trophy' },
  { id: 'games', label: 'Игры', art: 'cards' }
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

      // Картинка чуть выступает над карточкой, подпись — на своей планке под ней.
      const pic = icon(item.art, 40);
      pic.position.set(w / 2, 17);
      box.addChild(pic);

      const plank = new Graphics();
      plank.roundRect(3, 38, w - 6, 16, 8).fill({ color: 0x1a0c33, alpha: 0.7 });
      box.addChild(plank);

      const name = label(item.label, { size: 12, fill: UI.white, fit: w - 8 });
      name.anchor.set(0.5);
      name.position.set(w / 2, 46);
      box.addChild(name);

      const badge = new Graphics();
      badge.circle(w - 10, 8, 7).fill(UI.pink).stroke({ color: 0xffffff, width: 2 });
      badge.visible = false;
      box.addChild(badge);
      if (item.badge) this._badges.push({ badge, check: item.badge, rank: item.rank });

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

    this._badges.sort((a, b) => a.rank - b.rank);

    this.refresh();
    this._timer = setInterval(() => this.refresh(), 1000);
  }

  refresh() {
    let lit = false;
    this._badges.forEach(({ badge, check }) => {
      badge.visible = !lit && Boolean(check());
      if (badge.visible) lit = true;
    });
  }

  destroy(options) {
    clearInterval(this._timer);
    super.destroy(options);
  }
}

export default MetaRow;
