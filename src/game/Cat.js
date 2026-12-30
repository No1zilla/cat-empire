import { Container, Sprite, Graphics, Text, TextStyle, BitmapText } from 'pixi.js';
import { CONFIG } from '../config.js';
import { getCatTexture } from '../utils/catTextures.js';
import { getCatData, getCatWorldTint } from '../utils/catVisuals.js';

// Класс котика (TASK-015B: Rarity Visual System — Ауры 5+ уровней)
const LEVEL_STYLE = new TextStyle({
  fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
  fontSize: 11,
  fill: '#ffffff',
  fontWeight: 'bold',
  stroke: { color: '#2a1230', width: 2.5, join: 'round' }
});

export class Cat extends Container {
  constructor(level = 1, slotIndex = 0) {
    super();
    this.level = level;
    this.slotIndex = slotIndex;
    this._ticker = null;
    this._glowTicker = null;
    this._rarityTicker = null;
    this._animatedContainer = null;
    this._glowGraphic = null;
    this._rarityAura = null;
    this._glowColor = null;

    this._draw();
    this._startIdleAnimation();
    this._setupRarityAura();
  }

  _draw() {
    this.removeChildren();

    const cardWidth = CONFIG.CELL_SIZE - 2;  // 72px при CELL_SIZE=74
    const cardHeight = CONFIG.CELL_SIZE - 2; // 72px
    const catData = getCatData(this.level);

    // Главный контейнер котика
    const mainContainer = new Container();

    // 1. Мягкая тень под котиком
    const shadow = new Graphics();
    shadow.ellipse(cardWidth / 2, cardHeight - 6, 27, 8);
    shadow.fill({ color: 0x0c0524, alpha: 0.4 });
    mainContainer.addChild(shadow);

    const texture = getCatTexture(this.level);

    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5, 0.5);
      sprite.width = cardWidth + 4;
      sprite.height = cardWidth + 4;
      sprite.x = cardWidth / 2;
      sprite.y = cardHeight / 2 - 4;
      const tint = getCatWorldTint();
      if (tint && tint !== 0xffffff) sprite.tint = tint;
      mainContainer.addChild(sprite);
    } else {
      const emojiStyle = new TextStyle({ fontSize: 38, align: 'center' });
      const emojiText = new Text({ text: catData.emoji, style: emojiStyle });
      emojiText.anchor.set(0.5, 0.5);
      emojiText.x = cardWidth / 2;
      emojiText.y = cardHeight / 2;
      mainContainer.addChild(emojiText);
    }

    // 2. Уровень — кружок в углу цвета редкости, не закрывает мордочку
    const badgeX = cardWidth - 10;
    const badgeY = cardHeight - 10;

    const badgeBg = new Graphics();
    // Золотой медальон с камнем цвета редкости.
    badgeBg.circle(badgeX, badgeY + 1.5, 11.5).fill({ color: 0x2b1206, alpha: 0.35 });
    badgeBg.circle(badgeX, badgeY, 11.5).fill(0xffd36b);
    badgeBg.circle(badgeX, badgeY, 9).fill(catData.color || 0x241752);
    badgeBg.circle(badgeX, badgeY, 9).stroke({ color: 0x8a5410, width: 1 });
    mainContainer.addChild(badgeBg);

    // BitmapText берёт цифры из общего атласа: новый кот после слияния не загружает новую картинку.
    const levelText = new BitmapText({ text: String(this.level), style: LEVEL_STYLE });
    levelText.anchor.set(0.5, 0.5);
    levelText.x = badgeX;
    levelText.y = badgeY;
    mainContainer.addChild(levelText);

    this.addChild(mainContainer);
    this._animatedContainer = mainContainer;

    if (this._glowColor) {
      this._createGlowGraphic(this._glowColor);
    }
  }

  /** Когда PNG доехал после эмодзи-фолбэка — перерисовать котика. */
  /** Кот подрос на месте, без слияния. */
  setLevel(level) {
    this.level = level;
    this._stopIdleAnimation();
    this._draw();
    this._startIdleAnimation();
    this._setupRarityAura();
  }

  refreshArt() {
    if (!getCatTexture(this.level)) return;
    const glow = this._glowColor;
    this._stopIdleAnimation();
    this._draw();
    this._startIdleAnimation();
    this._setupRarityAura();
    if (glow) this.setGlow(true, glow);
  }

  // TASK-015B: Rarity Visual System — Аура под котиками 5+ уровня
  _setupRarityAura() {
    this._stopRarityAnimation();
    if (this._rarityAura) {
      if (this._rarityAura.parent) this._rarityAura.parent.removeChild(this._rarityAura);
      this._rarityAura.destroy();
      this._rarityAura = null;
    }

    if (this.level < 5) return;

    let auraColor = 0x9b59b6; // Lvl 5-8: Фиолетовый
    let strokeColor = 0xc084fc;

    if (this.level >= 9 && this.level <= 12) {
      auraColor = 0xffd700; // Lvl 9-12: Золотой
      strokeColor = 0xfbbf24;
    } else if (this.level >= 13) {
      auraColor = 0x00f2fe; // Lvl 13-15: Легендарный
      strokeColor = 0x38bdf8;
    }

    const cardWidth = CONFIG.CELL_SIZE - 2;

    // Сияние за котом: несколько прозрачных кругов вместо жёсткого овала.
    this._rarityAura = new Graphics();
    for (let ring = 0; ring < 4; ring++) {
      this._rarityAura.circle(cardWidth / 2, cardWidth / 2, 36 - ring * 6);
      this._rarityAura.fill({ color: ring > 1 ? strokeColor : auraColor, alpha: 0.13 });
    }

    this.addChildAt(this._rarityAura, 0);
  }

  _stopRarityAnimation() {
    if (this._rarityTicker) {
      cancelAnimationFrame(this._rarityTicker);
      this._rarityTicker = null;
    }
  }

  // TASK-011: Управление подсвечивающей пульсирующей аурой
  setGlow(enabled, color = 0xffd700) {
    if (!enabled) {
      this._stopGlowAnimation();
      if (this._glowGraphic) {
        if (this._glowGraphic.parent) {
          this._glowGraphic.parent.removeChild(this._glowGraphic);
        }
        this._glowGraphic.destroy();
        this._glowGraphic = null;
      }
      this._glowColor = null;
      return;
    }

    if (this._glowGraphic && this._glowColor === color) return;

    this._stopGlowAnimation();
    if (this._glowGraphic) {
      if (this._glowGraphic.parent) {
        this._glowGraphic.parent.removeChild(this._glowGraphic);
      }
      this._glowGraphic.destroy();
    }

    this._glowColor = color;
    this._createGlowGraphic(color);
    this._startGlowAnimation();
  }

  _createGlowGraphic(color) {
    const cardWidth = CONFIG.CELL_SIZE - 2;
    const cardHeight = CONFIG.CELL_SIZE - 2;

    this._glowGraphic = new Graphics();
    this._glowGraphic.roundRect(-1, -1, cardWidth + 2, cardHeight + 2, 16);
    this._glowGraphic.fill({ color: color, alpha: 0.1 });
    this._glowGraphic.stroke({ color: color, width: 3.0, alpha: 0.9 });

    this.addChildAt(this._glowGraphic, 0);
  }

  _startGlowAnimation() {
    const startTime = Date.now();
    const speed = 0.005;

    const tick = () => {
      if (!this._glowGraphic || this.destroyed) return;
      const elapsed = Date.now() - startTime;
      const pulse = 0.55 + Math.sin(elapsed * speed) * 0.4;
      this._glowGraphic.alpha = pulse;
      this._glowTicker = requestAnimationFrame(tick);
    };

    this._glowTicker = requestAnimationFrame(tick);
  }

  _stopGlowAnimation() {
    if (this._glowTicker) {
      cancelAnimationFrame(this._glowTicker);
      this._glowTicker = null;
    }
  }

  // Idle-анимация: котик плавно покачивается вверх-вниз
  _startIdleAnimation() {
    const amplitude = 3.5;
    const speed = 0.0028;
    const startTime = Date.now() + Math.random() * 1000;

    const tick = () => {
      if (!this._animatedContainer || this.destroyed) return;
      const elapsed = Date.now() - startTime;
      this._animatedContainer.y = Math.sin(elapsed * speed) * amplitude;
      this._ticker = requestAnimationFrame(tick);
    };

    this._ticker = requestAnimationFrame(tick);
  }

  _stopIdleAnimation() {
    if (this._ticker) {
      cancelAnimationFrame(this._ticker);
      this._ticker = null;
    }
  }

  // Анимация прыжка
  playJumpAnimation() {
    this._stopIdleAnimation();
    const startTime = Date.now();
    const duration = 350;
    const jumpHeight = 24;

    const animate = () => {
      if (this.destroyed) return;
      const elapsed = Date.now() - startTime;
      if (elapsed < duration) {
        const progress = elapsed / duration;
        const offsetY = -Math.sin(Math.PI * progress) * jumpHeight;
        if (this._animatedContainer) this._animatedContainer.y = offsetY;
        requestAnimationFrame(animate);
      } else {
        if (this._animatedContainer) this._animatedContainer.y = 0;
        this._startIdleAnimation();
      }
    };

    requestAnimationFrame(animate);
  }

  setLevel(newLevel) {
    this._stopIdleAnimation();
    this.level = newLevel;
    this._draw();
    this._startIdleAnimation();
    this._setupRarityAura();
  }

  destroy(options) {
    this._stopIdleAnimation();
    this._stopGlowAnimation();
    this._stopRarityAnimation();
    this._animatedContainer = null;
    super.destroy(options);
  }
}

export default Cat;
