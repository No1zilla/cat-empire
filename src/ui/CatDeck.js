import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { getCatData } from '../utils/catVisuals.js';
import { TOKENS } from '../styles/design-tokens.js';
import { UIUtils } from '../utils/UIUtils.js';
import { card, catPic, icon, label, UI } from './kit.js';
import { CAT_DECK_H, CAT_DECK_COMPACT_H, catDeckGrid, catDeckCell } from './catDeckLayout.js';

function arrow(x, y, side) {
  const g = new Graphics();
  g.poly([x - 4 * side, y - 7, x + 6 * side, y, x - 4 * side, y + 7]).fill(0xffe9a8).stroke({ color: 0xffe9a8, width: 2, join: 'round' });
  g.eventMode = 'none';
  return g;
}

/** Лента котиков под полем: открытые с доходом, закрытые силуэтами. */
export class CatDeck extends Container {
  constructor(app, maxUnlockedLevel = 1, onCardClick) {
    super();
    this.app = app;
    this.maxUnlockedLevel = Math.max(1, Math.min(15, maxUnlockedLevel || 1));
    this.onCardClick = onCardClick || (() => {});

    // Физика и параметры скролла
    this._currentX = 0;
    this._targetX = 0;
    this._velocity = 0;
    this._isDragging = false;
    this._dragStartX = 0;
    this._dragStartTargetX = 0;
    this._isMoved = false;
    this._lastMoveTime = 0;
    this._lastMoveX = 0;
    this._animRaf = null;
    this._deckH = CAT_DECK_H;

    this._draw();
    this._setupEvents();
    this._startSmoothLoop();

    this.scrollToLevel(1);
  }

  _draw() {
    this.removeChildren();

    const W = CONFIG.GAME_WIDTH;
    const deckH = this._deckH || CAT_DECK_H;
    const grid = catDeckGrid(deckH, W);
    this._grid = grid;
    this.eventMode = 'static';
    this.hitArea = new Rectangle(0, 0, W, deckH);

    // 1. Панель матового стекла (Glassmorphism): использование токенов panelBg & panelBorder
    const bg = card(W - 16, deckH, { dark: true, radius: TOKENS.radii.cell });
    bg.x = 8;
    this.addChild(bg);

    const compact = deckH < CAT_DECK_H;

    // 2. Заголовок "Котопедия (Открыто N/15)"
    const titleStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 15,
      fontWeight: '900',
      fill: CONFIG.COLORS.GOLD || '#ffd700',
    });
    const titleText = new Text({
        text: `Котопедия ${this.maxUnlockedLevel}/15`,
      style: titleStyle
    });
    titleText.position.set(22, 6);
    titleText.visible = !compact;
    this.addChild(titleText);
    this._title = titleText;

    // Кнопка перезапуска туториала "Обучение"
    const tutorialBtnStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 14,
      fontWeight: '800',
      fill: '#a8d8ff'
    });
    const tutorialBtn = new Text({ text: 'Обучение', style: tutorialBtnStyle });
    tutorialBtn.anchor.set(1, 0);
    tutorialBtn.position.set(W - 26, 7);
    tutorialBtn.eventMode = 'static';
    tutorialBtn.cursor = 'pointer';
    tutorialBtn.hitArea = new Rectangle(
      -Math.ceil(tutorialBtn.width) - 8,
      -8,
      Math.ceil(tutorialBtn.width) + 16,
      28
    );

    let lastTutTapTime = 0;
    const handleTutorialClick = (e) => {
      const now = Date.now();
      if (now - lastTutTapTime < 300) return;
      lastTutTapTime = now;

      if (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
      console.log('Tutorial button tapped!');
      if (window.game && typeof window.game.restartTutorial === 'function') {
        window.game.restartTutorial();
      } else if (typeof window.resetTutorial === 'function') {
        window.resetTutorial();
      } else {
        localStorage.removeItem('cat_empire_tutorial_done');
        location.reload();
      }
    };
    tutorialBtn.on('pointertap', handleTutorialClick);
    tutorialBtn.on('pointerover', () => { tutorialBtn.style.fill = '#ffd700'; });
    tutorialBtn.on('pointerout', () => { tutorialBtn.style.fill = '#a8d8ff'; });
    tutorialBtn.visible = !compact;
    this.addChild(tutorialBtn);

    // 3. Зона маскирования (ширина между стрелками без наслоения)
    const mask = new Graphics();
    mask.rect(grid.x - 3, grid.y - 3, grid.span + 6, deckH - grid.y);
    mask.fill(0xffffff);
    this.addChild(mask);

    this._cardsContainer = new Container();
    this._cardsContainer.mask = mask;
    this.addChild(this._cardsContainer);

    const { cardW, cardH } = grid;

    this._worldIndex = getCatData(1).worldIndex;
    this._cards = [];
    for (let level = 1; level <= 15; level++) this._addCard(level);

    // 4. Стрелки — только если есть куда листать
    if (grid.minX === 0) return;
    const btnSize = 28;
    const arrowY = Math.floor(grid.y + (grid.rows * (cardH + grid.gap) - grid.gap - btnSize) / 2);

    const leftBtn = new Graphics();
    leftBtn.roundRect(12, arrowY, btnSize, btnSize, 8);
    leftBtn.fill({ color: 0x4b3790, alpha: 0.98 });
    leftBtn.stroke({ color: 0xf0b843, width: 1.5 });
    leftBtn.label = 'Котопедия: влево';
    leftBtn.eventMode = 'static';
    leftBtn.cursor = 'pointer';
    leftBtn.hitArea = new Rectangle(12, arrowY, btnSize, btnSize);
    leftBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      this.scrollBy(3 * grid.unit);
    });
    this.addChild(leftBtn);

    this.addChild(arrow(12 + btnSize / 2, arrowY + btnSize / 2, -1));

    const rightBtn = new Graphics();
    rightBtn.roundRect(W - 40, arrowY, btnSize, btnSize, 8);
    rightBtn.fill({ color: 0x4b3790, alpha: 0.98 });
    rightBtn.stroke({ color: 0xf0b843, width: 1.5 });
    rightBtn.label = 'Котопедия: вправо';
    rightBtn.eventMode = 'static';
    rightBtn.cursor = 'pointer';
    rightBtn.hitArea = new Rectangle(W - 40, arrowY, btnSize, btnSize);
    rightBtn.on('pointerdown', (e) => {
      e.stopPropagation();
      this.scrollBy(-3 * grid.unit);
    });
    this.addChild(rightBtn);

    this.addChild(arrow(W - 40 + btnSize / 2, arrowY + btnSize / 2, 1));
  }

  _addCard(level) {
    const grid = this._grid;
    const { cardW, cardH } = grid;
    const isUnlocked = level <= this.maxUnlockedLevel;
    const catData = getCatData(level);
    const { column, row } = catDeckCell(level, grid);
    const x = grid.x + column * grid.unit;
    const y = grid.y + row * (cardH + grid.gap);

    const cardGroup = new Container();
    cardGroup.position.set(x, y);
    cardGroup.label = `Карточка кота ${level}`;
    cardGroup.eventMode = 'static';
    cardGroup.cursor = isUnlocked ? 'pointer' : 'default';
    cardGroup.interactiveChildren = false;
    cardGroup.hitArea = new Rectangle(0, 0, cardW, cardH);
    cardGroup.on('pointertap', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (this._isMoved) return;
      this.onCardClick(level, isUnlocked);
    });

    const best = level === this.maxUnlockedLevel;
    const cardBg = new Graphics();
    cardBg.roundRect(0, 0, cardW, cardH, 11).fill(best ? 0xffd34d : isUnlocked ? 0xb9a3ff : 0x5a479c);
    cardBg.roundRect(2, 2, cardW - 4, cardH - 4, 9).fill(isUnlocked ? 0x6a4fb8 : 0x3a2b73);
    if (isUnlocked) cardBg.ellipse(cardW / 2, cardH - 28, 19, 6).fill({ color: catData.color, alpha: 0.9 });
    cardGroup.addChild(cardBg);

    const picSize = Math.min(cardW - 4, cardH - 28);
    const pic = catPic(level, picSize, { locked: !isUnlocked });
    if (pic) {
      pic.position.set(cardW / 2, 3 + picSize / 2);
      cardGroup.addChild(pic);
    }
    const caption = label(isUnlocked ? `+${UIUtils.formatNumber(catData.income)}` : `ур. ${level}`, {
      size: 12, weight: '900', fill: isUnlocked ? '#fff3c9' : '#b9a8ee', fit: cardW - 8
    });
    caption.anchor.set(0.5);
    caption.position.set(cardW / 2, cardH - 12);
    cardGroup.addChild(caption);
    if (isUnlocked) {
      const lvl = label(String(level), { size: 12, weight: '900', fill: UI.white, outline: 0x2a1250 });
      lvl.position.set(6, 2);
      cardGroup.addChild(lvl);
    } else {
      const lock = icon('lock', 24);
      lock.position.set(cardW / 2, 5 + picSize / 2);
      cardGroup.addChild(lock);
    }

    this._cards[level] = cardGroup;
    this._cardsContainer.addChild(cardGroup);
  }

  _setupEvents() {
    this.eventMode = 'static';
    this.cursor = 'grab';
    this.hitArea = new Rectangle(0, 0, CONFIG.GAME_WIDTH, this._deckH || CAT_DECK_H);


    this.on('pointerdown', (e) => {
      this._isDragging = true;
      this._isMoved = false;
      this._velocity = 0;
      this._dragStartX = e.global.x;
      this._dragStartTargetX = this._targetX;
      this._lastMoveX = e.global.x;
      this._lastMoveTime = performance.now();
      this.cursor = 'grabbing';
    });

    this.on('pointermove', (e) => {
      if (!this._isDragging) return;
      const dx = e.global.x - this._dragStartX;
      if (Math.abs(dx) > 6) {
        this._isMoved = true;
      }

      const now = performance.now();
      const dt = now - this._lastMoveTime;
      if (dt > 0) {
        this._velocity = (e.global.x - this._lastMoveX) / dt * 15;
        this._lastMoveX = e.global.x;
        this._lastMoveTime = now;
      }

      let newX = this._dragStartTargetX + dx;
      if (newX > 0) newX *= 0.3;
      const { minX } = this._grid;
      if (newX < minX) newX = minX + (newX - minX) * 0.3;

      this._targetX = newX;
    });

    const onUp = (e) => {
      if (!this._isDragging) return;
      this._isDragging = false;
      this.cursor = 'grab';

      if (Math.abs(this._velocity) > 1) {
        this._targetX += this._velocity * 8;
      }

      this._targetX = this._snap(this._targetX);
    };

    this.on('pointerup', onUp);
    this.on('pointerupoutside', onUp);

    if (typeof window !== 'undefined') {
      window.addEventListener('wheel', (e) => {
        if (!this.destroyed && this.worldVisible) {
          const delta = e.deltaX || e.deltaY;
          if (delta !== 0) {
            this.scrollBy(-delta * 0.8);
          }
        }
      }, { passive: true });
    }
  }

  _startSmoothLoop() {

    const update = () => {
      if (this.destroyed) return;

      this._currentX += (this._targetX - this._currentX) * 0.22;
      if (this._cardsContainer) {
        this._cardsContainer.x = this._currentX;
      }

      if (!this._isDragging && Math.abs(this._velocity) > 0.1) {
        this._velocity *= 0.88;
      } else {
        this._velocity = 0;
      }

      this._animRaf = requestAnimationFrame(update);
    };

    this._animRaf = requestAnimationFrame(update);
  }

  scrollBy(deltaX) {

    this._targetX = Math.max(this._grid.minX, Math.min(0, this._targetX + deltaX));
  }

  /** Останавливаемся на границе карточки, а не на обрезанном коте. */
  _snap(x) {
    const { unit, minX } = this._grid;
    return Math.max(minX, Math.min(0, Math.round(x / unit) * unit)) || 0;
  }

  scrollToLevel(level) {
    const { column } = catDeckCell(level, this._grid);
    this._targetX = this._snap(-(column - this._grid.visible + 2) * this._grid.unit);
  }

  setDeckHeight(h) {
    const next = Math.max(CAT_DECK_COMPACT_H, Math.round(Number(h) || CAT_DECK_H));
    if (next === this._deckH) return;
    this._deckH = next;
    this._draw();
    this.scrollToLevel(this.maxUnlockedLevel);
    this._currentX = this._targetX;
    if (this._cardsContainer) this._cardsContainer.x = this._targetX;
  }

  updateMaxLevel(newMaxLevel) {
    const prev = this.maxUnlockedLevel;
    const next = Math.max(1, Math.min(15, newMaxLevel || 1));
    this.maxUnlockedLevel = next;
    // Другой мир меняет цвета всех карточек.
    if (this._worldIndex !== getCatData(1).worldIndex) {
      this._draw();
    } else if (next !== prev) {
      // Только изменившиеся: пересборка всей ленты рисовала три десятка надписей заново
      // как раз в момент слияния, открывшего нового кота.
      this._title.text = `Котопедия ${next}/15`;
      for (let level = Math.min(prev, next); level <= Math.max(prev, next); level++) {
        this._cards[level].destroy({ children: true });
        this._addCard(level);
      }
    }
    this.scrollToLevel(next);
  }

  destroy(options) {
    if (this._animRaf) {
      cancelAnimationFrame(this._animRaf);
      this._animRaf = null;
    }
    super.destroy(options);
  }
}

export default CatDeck;
