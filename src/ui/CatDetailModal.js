import { UIUtils } from '../utils/UIUtils.js';
import UIIcons from '../utils/UIIcons.js';
import { getCatData } from '../utils/catVisuals.js';
import { Panel, button, card, catPic, centered, icon, label, rays, UI, CONTENT_W } from './kit.js';

/** Редкость растёт с уровнем: 1–5, 6–10, 11–15. */
export function rarity(level) {
  return Math.min(3, Math.ceil(level / 5));
}

export function drawStars(level, size = 14) {
  return [1, 2, 3].map((n) => UIIcons.star(size, n <= rarity(level)));
}

/** Котик крупно: имя, редкость, доход. */
export class CatDetailModal extends Panel {
  constructor(app, level = 1, onClose) {
    const safe = Math.max(1, Math.min(15, level || 1));
    super(app, { title: getCatData(safe).name.toUpperCase(), height: 500, onClose });
    this.level = safe;
    this.refresh();
  }

  draw(content) {
    const data = getCatData(this.level);
    const shine = rays(130, Number(String(data.color).replace('#', '0x')) || 0xffb52e, 0.3);
    shine.position.set(CONTENT_W / 2, 132);
    content.addChild(shine);
    const pic = catPic(this.level, 230);
    if (pic) {
      pic.position.set(CONTENT_W / 2, 132);
      content.addChild(pic);
    }
    drawStars(this.level, 30).forEach((s, i) => {
      s.position.set(CONTENT_W / 2 - 51 + i * 36, 248);
      content.addChild(s);
    });
    centered(content, label(`Уровень ${this.level} из 15`, { size: 15, fill: UI.dim }), 282);

    const plate = card(CONTENT_W - 60, 50);
    plate.position.set(30, 310);
    const text = label(`+${UIUtils.formatNumber(data.income)} в секунду`, { size: 18, weight: '900', fill: UI.income });
    text.anchor.set(0.5);
    text.position.set(CONTENT_W / 2 + 16, 334);
    const coin = icon('coin', 32);
    coin.position.set(text.x - text.width / 2 - 22, 334);
    content.addChild(plate, text, coin);

    content.addChild(button(80, 374, CONTENT_W - 160, 48, 'Красавец!', UI.green, () => this.close(), { size: 18 }));
  }
}

export default CatDetailModal;
