import { addButtonArt, TEXT_SHIFT } from '../utils/art.js';
import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { buttonBody, faceText, priceTag, dimArt, waitShort, REASON_COLOR } from './actionButtonFace.js';
import { UIUtils } from '../utils/UIUtils.js';
import { ACTION_BTN_W, ACTION_BTN_H } from './actionRowLayout.js';
import { eventTracker } from '../analytics/EventTracker.js';

/**
 * Объёмная сочная кнопка «📦 Заполнить» (Янтарно-золотой градиент)
 */
export class FillAllButton extends Container {
  constructor(app, grid, economy, onTriggerFillAll) {
    super();
    this.app = app;
    this.grid = grid;
    this.economy = economy;
    this.onTriggerFillAll = onTriggerFillAll || (async () => {});

    this.label = 'Кнопка «Заполнить»';
    this._btnText = null;
    this._price = null;
    this._warningText = null;
    this._warningCoin = null;

    this._clickAnimTimeout = null;
    this._warningTimeout = null;

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.interactiveChildren = false;

    this._draw();
  }

  getFillData() {
    if (!this.grid || !this.economy) return { count: 0, cost: 0, fullCost: 0, freeSlotsCount: 0 };
    const freeSlotsCount = this.grid.slots.filter((slot) => slot === null).length;
    return this.economy.quoteFill(freeSlotsCount);
  }

  // Зовут раз в секунду и на каждое слияние: перерисовываем, только если видимое изменилось.
  updateLabel() {
    if (!this._price) return;
    const { count, cost, freeSlotsCount } = this.getFillData();

    const full = freeSlotsCount === 0;
    const poor = !full && count === 0;
    const ready = !full && !poor;
    // Монет нет даже на одного: ждать надо цену следующего кота, а не всего поля.
    const line = full ? 'поле полно'
      : poor ? waitShort(this.economy, this.economy.getCatCost())
        : `+${count} ${UIUtils.plural(count, 'кот', 'кота', 'котов')}`;
    const price = ready ? UIUtils.formatNumber(cost) : '';

    const key = `${line}|${price}`;
    if (this._labelKey === key) return;
    this._labelKey = key;

    this._bodyOn.visible = ready;
    this._bodyOff.visible = !ready;
    dimArt(this._art, this._btnText, !ready);

    this._btnText.y = ready ? 3 : 6;
    this._line.text = line;
    this._line.style.fill = ready ? '#ffffff' : REASON_COLOR;
    this._line.y = ready ? 25.5 : 33;
    this._price.visible = ready;
    if (ready) this._price.setPrice(price);
  }

  _draw() {
    this._labelKey = null;
    this.removeChildren();

    const btnWidth = ACTION_BTN_W;
    const btnHeight = ACTION_BTN_H;

    this._innerContainer = new Container();
    this._innerContainer.pivot.set(btnWidth / 2, btnHeight / 2);
    this._innerContainer.position.set(btnWidth / 2, btnHeight / 2);
    this.addChild(this._innerContainer);

    this._bodyOn = buttonBody(0xff9f2e);
    this._bodyOff = buttonBody(0x8a6846);
    this._bodyOff.visible = false;
    this._innerContainer.addChild(this._bodyOn, this._bodyOff);

    // 4. Текст кнопки "Заполнить"
    const titleStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 14,
      fontWeight: '900',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#000000', alpha: 0.5, blur: 3, distance: 1 }
    });

    this._btnText = new Text({ text: 'Заполнить', style: titleStyle });
    this._btnText.anchor.set(0.5, 0);
    this._btnText.position.set(btnWidth / 2 + TEXT_SHIFT, 6);
    this._innerContainer.addChild(this._btnText);

    this._art = addButtonArt(this._innerContainer, 'icon_litter');

    // 5. Вторая строка (сколько котов или причина) и цена
    this._line = faceText(12);
    this._price = priceTag(12, UIUtils.createCoinIcon(6), 6);
    this._price.y = 39.5;
    this._innerContainer.addChild(this._line, this._price);

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.interactiveChildren = false;
    this.hitArea = new Rectangle(0, 0, btnWidth, btnHeight);

    let lastFATapTime = 0;
    const triggerFillAllClick = (e) => {
      const now = Date.now();
      if (now - lastFATapTime < 100) return;
      lastFATapTime = now;

      if (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
      this.alpha = 0.92;
      this._playClickAnim();
      this._handleClick();
    };

    this.on('pointertap', triggerFillAllClick);
    this.on('pointerdown', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    });

    const onPointerRelease = () => {
      this.alpha = 1.0;
      if (!this.destroyed && this._innerContainer) {
        this._innerContainer.scale.set(1.0);
      }
    };

    this.on('pointerup', onPointerRelease);
    this.on('pointerupoutside', onPointerRelease);
    this.on('pointerout', onPointerRelease);
    this.on('pointercancel', onPointerRelease);

    this.on('pointerover', () => { this.alpha = 0.92; });

    this.updateLabel();
  }

  press() {
    this._handleClick();
  }

  _playClickAnim() {
    if (this._innerContainer) this._innerContainer.scale.set(0.90);
    if (this._clickAnimTimeout) clearTimeout(this._clickAnimTimeout);
    this._clickAnimTimeout = setTimeout(() => {
      if (!this.destroyed && this._innerContainer) this._innerContainer.scale.set(1.0);
    }, 100);
  }

  _showWarning(text, showCoin = false) {
    if (this._warningText) {
      this.removeChild(this._warningText);
      this._warningText.destroy();
      this._warningText = null;
    }
    if (this._warningCoin) {
      this.removeChild(this._warningCoin);
      this._warningCoin.destroy();
      this._warningCoin = null;
    }
    if (this._warningTimeout) {
      clearTimeout(this._warningTimeout);
      this._warningTimeout = null;
    }

    const warnStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 13,
      fontWeight: 'bold',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#e74c3c', alpha: 0.9, blur: 3 }
    });

    this._warningText = new Text({
      text: text,
      style: warnStyle
    });
    this._warningText.anchor.set(0.5, 0.5);
    this._warningText.position.set(ACTION_BTN_W / 2, -18);
    this.addChild(this._warningText);

    if (showCoin) {
      this._warningCoin = UIUtils.createCoinIcon(7, true);
      this._warningCoin.position.set(ACTION_BTN_W / 2 + this._warningText.width / 2 + 6, -18);
      this.addChild(this._warningCoin);
    }

    this._warningTimeout = setTimeout(() => {
      if (this._warningText) {
        this.removeChild(this._warningText);
        this._warningText.destroy();
        this._warningText = null;
      }
      if (this._warningCoin) {
        this.removeChild(this._warningCoin);
        this._warningCoin.destroy();
        this._warningCoin = null;
      }
    }, 1200);
  }

  async _handleClick() {
    if (this._isClickProcessing) return;
    this._isClickProcessing = true;

    try {
      const data = this.getFillData();

      if (data.freeSlotsCount === 0) {
        this._showWarning('Нет свободных мест!');
        eventTracker.trackActionBlocked('grid_full', { context: 'fill_all' });
        return;
      }

      if (data.count === 0 || (this.economy && !this.economy.canAfford(data.cost))) {
        this._showWarning('Мало монет!');
        eventTracker.trackActionBlocked('no_coins', {
          context: 'fill_all',
          cost: Number(data.cost) || 0,
          free_slots: Number(data.freeSlotsCount) || 0,
          balance: this.economy ? Number(this.economy.coins) || 0 : 0
        });
        return;
      }

      await this.onTriggerFillAll(data.count, data.cost);
      this.updateLabel();
    } finally {
      setTimeout(() => {
        this._isClickProcessing = false;
      }, 50);
    }
  }

  destroy(options) {
    if (this._clickAnimTimeout) {
      clearTimeout(this._clickAnimTimeout);
      this._clickAnimTimeout = null;
    }
    if (this._warningTimeout) {
      clearTimeout(this._warningTimeout);
      this._warningTimeout = null;
    }
    super.destroy(options);
  }
}

export default FillAllButton;
