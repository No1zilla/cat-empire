import { addButtonArt, TEXT_SHIFT } from '../utils/art.js';
import { buttonBody, faceText, priceTag, dimArt, waitShort, REASON_COLOR } from '../ui/actionButtonFace.js';
import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import UIIcons from '../utils/UIIcons.js';
import { Cat } from './Cat.js';
import { UIUtils } from '../utils/UIUtils.js';
import { ACTION_BTN_W, ACTION_BTN_H } from '../ui/actionRowLayout.js';
import { eventTracker } from '../analytics/EventTracker.js';

// Полоска накопления на цену: справа от значка, внутри кнопки.
const BAR_X = 42;
const BAR_Y = 33;
const BAR_W = 78;
const BAR_H = 13;

/**
 * Система спавна и покупки котиков (Чистая сочная 3D кнопка без наслоений текста)
 */
export class SpawnSystem extends Container {
  constructor(app, grid, economy, onCoinSpend) {
    super();
    this.app = app;
    this.grid = grid;
    this.economy = economy;
    this.onCoinSpend = onCoinSpend || (() => {});
    this.dragSystem = null;
    this.label = 'Кнопка «Купить»';
    this._btnText = null;
    this._price = null;
    this._warningText = null;

    this._holdTimeout = null;
    this._holdInterval = null;

    this._createButton();
    this.updateButtonLabel();
  }

  // Зовут раз в секунду и на каждое слияние: перерисовываем, только если видимое изменилось.
  updateButtonLabel() {
    if (!this._price) return;
    const economy = this.economy;
    const cost = economy ? economy.getCatCost() : 10;
    const level = economy ? economy.getSpawnLevel() : 1;
    const title = level > 1 ? `Кот ${level} ур.` : 'Купить';
    const price = UIUtils.formatNumber(cost);

    const full = Boolean(this.grid) && !this.grid.slots.includes(null);
    const poor = !full && Boolean(economy) && !economy.canAfford(cost);
    const reason = full ? 'поле полно' : (poor ? waitShort(economy, cost) : '');
    const barPx = poor ? Math.floor(BAR_W * Math.max(0, Math.min(1, economy.coins / cost))) : 0;

    const key = `${title}|${price}|${reason}|${barPx}`;
    if (this._labelKey === key) return;
    this._labelKey = key;

    const muted = full || poor;
    this._bodyOn.visible = !muted;
    this._bodyOff.visible = muted;
    dimArt(this._btnIcon, this._btnText, muted);

    if (this._btnText.text !== title) this._btnText.text = title;
    this._btnText.y = poor ? 3 : 6;

    this._reason.visible = muted;
    this._reason.text = reason;
    this._reason.y = poor ? 25.5 : 33;

    // Цена: в обычном виде строкой, при нехватке монет — внутри полоски накопления.
    this._price.visible = !full;
    this._price.y = poor ? BAR_Y + BAR_H / 2 : 33;
    this._price.scale.set(poor ? 0.85 : 1);
    this._price.setPrice(price);

    this._bar.visible = poor;
    if (poor && this._barPx !== barPx) {
      this._barPx = barPx;
      this._barFill.clear();
      if (barPx > 0) this._barFill.roundRect(BAR_X, BAR_Y, Math.max(8, barPx), BAR_H, 5).fill({ color: CONFIG.COLORS.ACCENT || 0xff5e62 });
    }
  }

  // Создание кнопки покупки (одна ширина с Заполнить / Соединить)
  _createButton() {
    this._labelKey = null;
    const btnWidth = ACTION_BTN_W;
    const btnHeight = ACTION_BTN_H;

    this.removeChildren();

    this._innerContainer = new Container();
    this._innerContainer.pivot.set(btnWidth / 2, btnHeight / 2);
    this._innerContainer.position.set(btnWidth / 2, btnHeight / 2);
    this.addChild(this._innerContainer);

    // TASK-119: тело кнопки собирается из слоёв материала — кант, градиент,
    // верхний блик, нижняя внутренняя тень. Плоская заливка с полоской блика
    // читалась как веб-кнопка, а не как игровая.
    this._bodyOn = buttonBody(CONFIG.COLORS.ACCENT || 0xff5e62);
    this._bodyOff = buttonBody(0x87485c);
    this._bodyOff.visible = false;
    this._innerContainer.addChild(this._bodyOn, this._bodyOff);

    // 4. Единый чёткий текст на кнопке
    const titleStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 14,
      fontWeight: '900',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#000000', alpha: 0.5, blur: 3, distance: 1 }
    });

    // TASK-118: иконка вектором вместо эмодзи в строке.
    this._btnText = new Text({ text: 'Купить', style: titleStyle });
    this._btnText.anchor.set(0.5, 0);
    this._innerContainer.addChild(this._btnText);
    this._btnIcon = addButtonArt(this._innerContainer, 'icon_basket');
    if (this._btnIcon) {
      this._btnText.position.set(btnWidth / 2 + TEXT_SHIFT, 6);
    } else {
      this._btnIcon = UIIcons.paw(15, 0xffffff);
      this._innerContainer.addChild(this._btnIcon);
      UIIcons.centerIconLabel(this._btnIcon, this._btnText, btnWidth / 2, 6);
    }

    this._bar = new Container();
    const track = new Graphics();
    track.roundRect(BAR_X, BAR_Y, BAR_W, BAR_H, 5).fill({ color: 0x000000, alpha: 0.45 });
    this._barFill = new Graphics();
    this._barPx = 0;
    this._bar.addChild(track, this._barFill);
    this._bar.visible = false;

    this._reason = faceText(12, REASON_COLOR);
    this._price = priceTag(13, UIUtils.createCoinIcon(6), 6);
    this._innerContainer.addChild(this._bar, this._reason, this._price);

    // 5. Настройка интерактивности и Hold-to-Buy
    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.interactiveChildren = false;
    this.hitArea = new Rectangle(0, 0, btnWidth, btnHeight);

    let lastSpawnTapTime = 0;
    const handleSpawnPress = (e) => {
      const now = Date.now();
      if (now - lastSpawnTapTime < 300) return;
      lastSpawnTapTime = now;

      if (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
      this._playClickAnim();
      this._spawnCat();
      this._startHold();
    };

    // Нажатие дольше 300 мс приходило дважды, на касание и на отпускание, и покупало двух котов.
    let downSeen = false;
    const onDown = (e) => { downSeen = true; handleSpawnPress(e); };
    const onTap = (e) => { if (!downSeen) handleSpawnPress(e); };
    ['pointerdown', 'touchstart'].forEach((type) => this.on(type, onDown));
    ['pointertap', 'tap', 'click'].forEach((type) => this.on(type, onTap));

    const stopHandler = () => this._stopHold();
    this._globalStopHandler = stopHandler;

    this.on('pointerup', stopHandler);
    this.on('pointerupoutside', stopHandler);
    this.on('pointerout', () => {
      this.alpha = 1.0;
      stopHandler();
    });
    this.on('pointercancel', stopHandler);
    this.on('touchend', stopHandler);

    window.addEventListener('pointerup', stopHandler);
    window.addEventListener('touchend', stopHandler);
    window.addEventListener('blur', stopHandler);

    this.on('pointerover', () => {
      this.alpha = 0.92;
    });
  }

  pressDown() {
    this._playClickAnim();
    this._spawnCat();
    this._startHold();
  }

  pressUp() {
    this._stopHold();
  }

  _startHold() {
    this._stopHold();
    this._holdTimeout = setTimeout(() => {
      this._holdInterval = setInterval(() => {
        this._spawnCat();
      }, 140);
    }, 280);
  }

  _stopHold() {
    if (this._holdTimeout) {
      clearTimeout(this._holdTimeout);
      this._holdTimeout = null;
    }
    if (this._holdInterval) {
      clearInterval(this._holdInterval);
      this._holdInterval = null;
    }
  }

  destroy(options) {
    if (this._globalStopHandler) {
      window.removeEventListener('pointerup', this._globalStopHandler);
      window.removeEventListener('touchend', this._globalStopHandler);
      window.removeEventListener('blur', this._globalStopHandler);
    }
    this._stopHold();
    super.destroy(options);
  }

  _playClickAnim() {
    this.scale.set(0.94);
    setTimeout(() => {
      if (!this.destroyed) this.scale.set(1.0);
    }, 80);
  }

  _showWarning(text) {
    if (this._warningText) {
      this.removeChild(this._warningText);
      this._warningText.destroy();
      this._warningText = null;
    }

    const style = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 12,
      fontWeight: 'bold',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#e74c3c', alpha: 0.9, blur: 3 }
    });

    this._warningText = new Text({ text, style });
    this._warningText.anchor.set(0.5, 0.5);
    this._warningText.position.set(ACTION_BTN_W / 2, -15);
    this.addChild(this._warningText);

    setTimeout(() => {
      if (this._warningText) {
        this.removeChild(this._warningText);
        this._warningText.destroy();
        this._warningText = null;
      }
    }, 1000);
  }

  async _spawnCat() {
    const cost = this.economy ? this.economy.getCatCost() : 10;

    const emptySlot = this.grid.getFreeSlotIndex ? this.grid.getFreeSlotIndex() : -1;
    if (emptySlot === -1) {
      this._showWarning('Поле полно!');
      eventTracker.trackActionBlocked('grid_full', { context: 'buy_cat' });
      return;
    }

    if (this.economy && !this.economy.canAfford(cost)) {
      this._showWarning(this.economy.waitText(cost));
      eventTracker.trackActionBlocked('no_coins', {
        context: 'buy_cat',
        cost: Number(cost),
        balance: Number(this.economy.coins) || 0
      });
      return;
    }

    if (this.economy) {
      this.economy.spend(cost);
      this.economy.totalCatsBought++;
      this.economy.totalCatsCreated++;
    }

    const spawnLevel = this.economy ? this.economy.getSpawnLevel() : 1;
    const cat = new Cat(spawnLevel, emptySlot);
    cat.scale.set(0);
    this.grid.addCat(cat, emptySlot);
    cat.playJumpAnimation();

    if (this.dragSystem && typeof this.dragSystem.makeDraggable === 'function') {
      this.dragSystem.makeDraggable(cat);
    }

    this._animateBounce(cat);
    this.updateButtonLabel();
    // onCoinSpend уводит состояние в storageService (localStorage + VK Storage + сервер).
    // TASK-106: здесь же стоял прямой вызов saveProgress() в обход storageService —
    // он дублировал это сохранение и шёл мимо всех проверок, поэтому неподтверждённый
    // стартовый снимок всё равно затирал облако. Единственный путь сохранения — через
    // storageService, иначе защиту можно обойти, не заметив.
    this.onCoinSpend(cost);
  }

  _animateBounce(cat) {
    const start = performance.now();
    const bounce = () => {
      if (cat.destroyed) return;
      const elapsed = performance.now() - start;
      if (elapsed < 150) {
        const p = elapsed / 150;
        cat.scale.set(p * 1.12);
      } else if (elapsed < 250) {
        const p = (elapsed - 150) / 100;
        cat.scale.set(1.12 - p * 0.12);
      } else {
        cat.scale.set(1.0);
        return;
      }
      requestAnimationFrame(bounce);
    };
    requestAnimationFrame(bounce);
  }
}

export default SpawnSystem;
