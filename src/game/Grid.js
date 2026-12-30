import { getArt } from '../utils/art.js';
import { Container, Graphics, FillGradient, Sprite } from 'pixi.js';
import { CONFIG } from '../config.js';
import { Cat } from './Cat.js';

// Класс игрового поля 5x5 (TASK-016: getActiveCatsCount)
export class Grid extends Container {
  constructor(app) {
    super();
    this.app = app;
    this.slots = new Array(25).fill(null); // null = пусто, Cat = объект котика

    this._drawBackground();
    this._drawCells();
  }

  // TASK-016: Метод получения количества активных котиков на сетке (0..25)
  getActiveCatsCount() {
    return this.slots.filter((cat) => cat !== null).length;
  }

  refreshCatArt() {
    this.slots.forEach((cat) => {
      if (cat && typeof cat.refreshArt === 'function') cat.refreshArt();
    });
  }

  // Поле: тёмный бархат в золотой раме — светлые и тёмные коты читаются одинаково.
  _drawBackground() {
    const size = CONFIG.GRID_SIZE * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING) + CONFIG.GRID_PADDING;
    const frame = 8;
    const gold = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local' });
    gold.addColorStop(0, 0xffe9a8);
    gold.addColorStop(0.5, 0xf0b843);
    gold.addColorStop(1, 0xb87a1e);

    const tray = new Graphics();
    tray.roundRect(-frame, -frame + 7, size + frame * 2, size + frame * 2, 26).fill({ color: 0x1a0c33, alpha: 0.35 });
    tray.roundRect(-frame, -frame, size + frame * 2, size + frame * 2, 26).fill(gold);
    const wood = getArt('wood');
    tray.roundRect(-3, -3, size + 6, size + 6, 21).fill(wood ? { texture: wood, color: 0xb9824f, textureSpace: 'local' } : 0x241752);
    this.addChild(tray);
  }

  // 25 утопленных ячеек
  _drawCells() {
    const cushion = getArt('cushion');
    if (cushion) {
      const c = CONFIG.CELL_SIZE;
      const shade = new Graphics();
      this.addChild(shade);
      for (let i = 0; i < 25; i++) {
        const x = CONFIG.GRID_PADDING + (i % 5) * (c + CONFIG.GRID_PADDING);
        const y = CONFIG.GRID_PADDING + Math.floor(i / 5) * (c + CONFIG.GRID_PADDING);
        shade.roundRect(x + 2, y + 6, c - 3, c - 3, 18).fill({ color: 0x2b1206, alpha: 0.3 });
        const pad = new Sprite(cushion);
        pad.position.set(x - 1, y - 1);
        pad.width = c + 2;
        pad.height = c + 2;
        // Лавандовая: на кремовой белый котик терялся бы.
        // Шахматка: ряд из двадцати пяти одинаковых подушек выглядит обоями.
        pad.tint = i % 2 ? 0xc6aef2 : 0xdccbfa;
        this.addChild(pad);
      }
      return;
    }

    const velvet = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local' });
    velvet.addColorStop(0, 0x3a2a77);
    velvet.addColorStop(1, 0x55409c);

    const cells = new Graphics();
    for (let i = 0; i < 25; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const x = CONFIG.GRID_PADDING + col * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING);
      const y = CONFIG.GRID_PADDING + row * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING);
      const c = CONFIG.CELL_SIZE;
      cells.roundRect(x, y, c, c, 16).fill(velvet);
      cells.roundRect(x + 1, y + 1, c - 2, c - 2, 15).stroke({ color: 0xb9a3ff, width: 1.5, alpha: 0.35 });
    }
    this.addChild(cells);
  }

  // Получить котика в указанном слоте
  getCatAtSlot(slotIndex) {
    if (slotIndex < 0 || slotIndex >= 25) return null;
    return this.slots[slotIndex] || null;
  }

  // Получить позицию для котика внутри слота
  getSlotPosition(slotIndex) {
    const col = slotIndex % 5;
    const row = Math.floor(slotIndex / 5);

    const cellX = CONFIG.GRID_PADDING + col * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING);
    const cellY = CONFIG.GRID_PADDING + row * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING);

    return {
      x: cellX + 1,
      y: cellY + 1
    };
  }

  // TASK-011: Проверяет, есть ли у котика в смежных ячейках котик ТОГО ЖЕ уровня
  hasAdjacentMatchingCat(slotIndex) {
    const cat = this.getCatAtSlot(slotIndex);
    if (!cat) return false;

    const col = slotIndex % 5;
    const row = Math.floor(slotIndex / 5);

    const neighbors = [
      col > 0 ? this.getCatAtSlot(slotIndex - 1) : null, // Влево
      col < 4 ? this.getCatAtSlot(slotIndex + 1) : null, // Вправо
      row > 0 ? this.getCatAtSlot(slotIndex - 5) : null, // Вверх
      row < 4 ? this.getCatAtSlot(slotIndex + 5) : null, // Вниз
    ];

    return neighbors.some((n) => n !== null && n.level === cat.level);
  }

  // TASK-011: Управление умной подсветкой котиков
  updateBoardGlow(draggingCat = null) {
    for (let i = 0; i < 25; i++) {
      const cat = this.slots[i];
      if (!cat) continue;

      if (draggingCat === null) {
        // Режим покоя
        if (this.hasAdjacentMatchingCat(i)) {
          cat.setGlow(true, 0xffd700); // мягкий золотой свет
        } else {
          cat.setGlow(false);
        }
      } else {
        // Режим Drag (перетаскивание)
        if (cat !== draggingCat && cat.level === draggingCat.level) {
          cat.setGlow(true, 0x00ff88); // яркий изумрудный свет
        } else {
          cat.setGlow(false);
        }
      }
    }
  }

  // Возвращает первый свободный индекс слота или -1
  getFreeSlotIndex() {
    return this.slots.findIndex((slot) => slot === null);
  }

  getFirstEmptySlot() {
    return this.getFreeSlotIndex();
  }

  // Добавить котика в слот
  addCat(cat, slotIndex) {
    if (slotIndex < 0 || slotIndex >= 25) return;

    if (this.slots[slotIndex] && this.slots[slotIndex] !== cat) {
      this.removeCat(slotIndex);
    }

    this.slots[slotIndex] = cat;
    cat.slotIndex = slotIndex;

    const pos = this.getSlotPosition(slotIndex);
    cat.position.set(pos.x, pos.y);

    if (cat.parent !== this) {
      this.addChild(cat);
    }

    this.updateBoardGlow();
    this.updateMatchingPairHighlights();
  }

  // Удалить котика из слота
  removeCat(slotIndex) {
    if (this.slots[slotIndex]) {
      const cat = this.slots[slotIndex];
      cat.setGlow(false);
      if (cat.parent === this) {
        this.removeChild(cat);
      }
      this.slots[slotIndex] = null;
      // Без destroy() покачивание убранного кота крутится вечно: игра тупит тем сильнее, чем дольше играют.
      cat.destroy({ children: true });
    }
    this.updateBoardGlow();
    this.updateMatchingPairHighlights();
  }

  /** Котам ниже level пары больше не найдётся: подтягиваем их. Возвращает, сколько подросло. */
  raiseTo(level) {
    const weak = this.slots.filter((cat) => cat && cat.level < level);
    weak.forEach((cat) => cat.setLevel(level));
    if (weak.length) {
      this.updateBoardGlow();
      this.updateMatchingPairHighlights();
    }
    return weak.length;
  }

  // Экспорт состояния слотов
  exportState() {
    const state = [];
    for (let i = 0; i < 25; i++) {
      if (this.slots[i] !== null) {
        state.push({
          slotIndex: i,
          catLevel: this.slots[i].level
        });
      }
    }
    return state;
  }

  // Импорт состояния
  importState(gridStateArr) {
    for (let i = 0; i < 25; i++) {
      this.removeCat(i);
    }

    if (!gridStateArr) return;

    let items = gridStateArr;
    if (typeof gridStateArr === 'string') {
      try {
        items = JSON.parse(gridStateArr);
      } catch (e) {
        items = [];
      }
    }

    if (Array.isArray(items)) {
      items.forEach((item) => {
        if (item && item.slotIndex >= 0 && item.slotIndex < 25) {
          const cat = new Cat(item.catLevel || 1, item.slotIndex);
          this.addCat(cat, item.slotIndex);
        }
      });
    }

    this.updateBoardGlow();
    this.updateMatchingPairHighlights();
  }

  // TASK-025: Пульсирующая подсветка парных котиков одинакового уровня
  updateMatchingPairHighlights() {
    if (!this._pairGlowContainer) {
      this._pairGlowContainer = new Container();
      // Сразу над ячейками (рама и ячейки — два слоя), под котами.
      this.addChildAt(this._pairGlowContainer, Math.min(2, this.children.length));
    }
    // Рамки создаются один раз и переключаются: метод зовут на каждое добавление и удаление кота.
    this._pairGlows = this._pairGlows || [];
    this._pairGlows.forEach((glow) => { if (glow) glow.visible = false; });

    const levelCounts = {};
    for (let i = 0; i < 25; i++) {
      const cat = this.slots[i];
      if (cat && cat.level < CONFIG.MAX_CAT_LEVEL) {
        levelCounts[cat.level] = (levelCounts[cat.level] || 0) + 1;
      }
    }

    const pairLevels = new Set(
      Object.keys(levelCounts)
        .filter((lvl) => levelCounts[lvl] >= 2)
        .map((lvl) => parseInt(lvl, 10))
    );

    if (pairLevels.size === 0) return;

    for (let i = 0; i < 25; i++) {
      const cat = this.slots[i];
      if (cat && pairLevels.has(cat.level)) {
        let pairGlow = this._pairGlows[i];
        if (!pairGlow) {
          const col = i % 5;
          const row = Math.floor(i / 5);
          const cellX = CONFIG.GRID_PADDING + col * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING);
          const cellY = CONFIG.GRID_PADDING + row * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING);
          pairGlow = new Graphics();
          pairGlow.roundRect(cellX - 2, cellY - 2, CONFIG.CELL_SIZE + 4, CONFIG.CELL_SIZE + 4, 22);
          pairGlow.stroke({ color: 0xffb62e, alpha: 0.95, width: 3 });
          pairGlow.fill({ color: 0xffd86b, alpha: 0.1 });
          this._pairGlows[i] = pairGlow;
          this._pairGlowContainer.addChild(pairGlow);
        }
        pairGlow.visible = true;
      }
    }
  }
}

export default Grid;
