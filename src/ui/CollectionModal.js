import { Container, Graphics, Rectangle } from 'pixi.js';
import { getCatData, setCatWorld } from '../utils/catVisuals.js';
import { UIUtils } from '../utils/UIUtils.js';
import { CatDetailModal, drawStars } from './CatDetailModal.js';
import { Panel, card, catPic, icon, label, UI, CONTENT_W } from './kit.js';

const COLS = 3;
const GAP = 7;
const TILE_W = (CONTENT_W - GAP * (COLS - 1)) / COLS;

/** Котопедия: пятнадцать котиков, закрытые — силуэтами. */
export class CollectionModal extends Panel {
  constructor(app, maxUnlockedLevel = 1, onClose, extra = {}) {
    const cleared = Number(extra.worldsCleared || 0);
    super(app, {
      title: 'КОТОПЕДИЯ',
      height: 664,
      tabs: cleared >= 1 ? [{ id: 1, label: 'Луга' }, { id: 2, label: 'Дюны' }] : [],
      tab: extra.worldIndex || 1,
      onClose
    });
    this.maxUnlockedLevel = Math.max(1, Math.min(15, maxUnlockedLevel || 1));
    this.viewWorld = extra.worldIndex || 1;
    this.bestByWorld = extra.bestByWorld || {};
    this.refresh();
  }

  draw(content, tab) {
    const world = tab || this.viewWorld;
    setCatWorld(world);
    const best = Math.max(1, Number(this.bestByWorld[world] || (world === this.viewWorld ? this.maxUnlockedLevel : 1)));
    const h = (this.contentH - GAP * 4) / 5;
    for (let level = 1; level <= 15; level++) {
      const tile = this._tile(level, level <= best, h);
      tile.position.set(((level - 1) % COLS) * (TILE_W + GAP), Math.floor((level - 1) / COLS) * (h + GAP));
      content.addChild(tile);
    }
  }

  _tile(level, open, h) {
    const box = new Container();
    const data = getCatData(level);
    box.addChild(card(TILE_W, h, { radius: 14 }));
    const back = new Graphics();
    back.roundRect(5, 5, TILE_W - 10, h - 34, 10).fill({ color: open ? data.color : 0xbfa57e, alpha: open ? 0.55 : 0.45 });
    box.addChild(back);
    const picSize = Math.min(h - 26, 82);
    const pic = catPic(level, picSize, { locked: !open });
    if (pic) {
      pic.position.set(TILE_W / 2, 3 + picSize / 2);
      box.addChild(pic);
    }

    const name = label(open ? data.name : `Откроется на ${level} ур.`, {
      size: open ? 13 : 11, fill: open ? UI.text : UI.dim, weight: '900', fit: TILE_W - 12
    });
    name.anchor.set(0.5);
    name.position.set(TILE_W / 2, h - 16);
    box.addChild(name);

    if (!open) {
      const lock = icon('lock', 34);
      lock.position.set(TILE_W / 2, h / 2 - 12);
      box.addChild(lock);
      return box;
    }
    drawStars(level, 13).forEach((s, i) => {
      s.position.set(8 + i * 13, 8);
      box.addChild(s);
    });
    const income = label(`+${UIUtils.formatNumber(data.income)}/с`, { size: 12, fill: UI.white, weight: '900', outline: 0x1c5a34 });
    income.anchor.set(1, 0);
    income.position.set(TILE_W - 9, h - 47);
    box.addChild(income);

    box.label = `Плитка кота ${level}`;
    box.eventMode = 'static';
    box.cursor = 'pointer';
    box.interactiveChildren = false;
    box.hitArea = new Rectangle(0, 0, TILE_W, h);
    box.on('pointertap', (e) => {
      e.stopPropagation();
      this.addChild(new CatDetailModal(this.app, level));
    });
    return box;
  }
}

export default CollectionModal;
