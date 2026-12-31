import { addButtonArt, TEXT_SHIFT } from '../utils/art.js';
import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { AdModal } from './AdModal.js';
import { OutOfRubiesModal } from './OutOfRubiesModal.js';
import { buttonBody, faceText, priceTag, dimArt, REASON_COLOR, TEXT_X } from './actionButtonFace.js';
import { UIUtils } from '../utils/UIUtils.js';
import UIIcons from '../utils/UIIcons.js';
import { ACTION_BTN_W, ACTION_BTN_H } from './actionRowLayout.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { storageService } from '../services/StorageService.js';
import { vault } from '../game/Vault.js';

/**
 * Объёмная кнопка бустера «⚡ Соединить все» с анимацией нажатия и градиентом
 */
export class AutoMergeButton extends Container {
  constructor(app, economy, onTriggerAutoMerge, onOpenShop, onRescue, grid) {
    super();
    this.app = app;
    this.economy = economy;
    this.grid = grid;
    this.onTriggerAutoMerge = onTriggerAutoMerge || (async () => {});
    this.onOpenShop = onOpenShop || (() => {});
    this.onRescue = onRescue || (() => false);

    this._btnText = null;
    this.label = 'Кнопка «Соединить»';
    this._line = null;
    this._warningText = null;

    this._clickAnimTimeout = null;
    this._warningTimeout = null;
    this._timerInterval = null;

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.interactiveChildren = false;

    this._draw();
    this.updateLabel();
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

    this._bodyOn = buttonBody(0x8b5cf6);
    this._bodyOff = buttonBody(0x5b4b82);
    this._bodyAd = buttonBody(0x2fbf6b);
    this._innerContainer.addChild(this._bodyOn, this._bodyOff, this._bodyAd);

    // 4. Текст кнопки "Соединить"
    const titleStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 14,
      fontWeight: '900',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#000000', alpha: 0.5, blur: 3, distance: 1 }
    });

    this._btnText = new Text({ text: 'Соединить', style: titleStyle });
    this._btnText.anchor.set(0.5, 0);
    this._btnText.position.set(btnWidth / 2 + TEXT_SHIFT, 6);
    this._innerContainer.addChild(this._btnText);

    // 5. Вторая строка: цена в рубинах, «бесплатно», причина или ролик за рубины
    this._gemPrice = priceTag(13, UIUtils.createGemIcon(9), 9);
    this._gemPrice.y = 33;
    this._line = faceText(13);
    this._adOffer = this._createAdOffer();
    this._innerContainer.addChild(this._gemPrice, this._line, this._adOffer);

    this._art = addButtonArt(this._innerContainer, 'icon_bolt');
    this.updateLabel();

    this.eventMode = 'static';
    this.cursor = 'pointer';
    this.interactiveChildren = false;
    this.hitArea = new Rectangle(0, 0, btnWidth, btnHeight);

    let lastAMTapTime = 0;
    const triggerAutoMergeClick = (e) => {
      const now = Date.now();
      if (now - lastAMTapTime < 300) return;
      lastAMTapTime = now;

      if (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
      console.log('⚡ AutoMerge button tapped!');
      this.alpha = 0.92;
      this._playClickAnim();
      this._handleClick();
    };

    this.on('pointertap', triggerAutoMergeClick);
    this.on('pointerdown', triggerAutoMergeClick);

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

  _showWarning(text) {
    if (this._warningText) {
      this.removeChild(this._warningText);
      this._warningText.destroy();
      this._warningText = null;
    }
    if (this._warningTimeout) {
      clearTimeout(this._warningTimeout);
      this._warningTimeout = null;
    }

    const warnStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 13,
      fontWeight: 'bold',
      fill: '#ff4757',
      align: 'center'
    });

    this._warningText = new Text({ text, style: warnStyle });
    this._warningText.anchor.set(0.5, 0.5);
    this._warningText.position.set(ACTION_BTN_W / 2, -18);
    this.addChild(this._warningText);

    this._warningTimeout = setTimeout(() => {
      if (this._warningText) {
        this.removeChild(this._warningText);
        this._warningText.destroy();
        this._warningText = null;
      }
    }, 1200);
  }

  /** Ролик «+5 рубинов», когда на слияние не хватает. */
  _createAdOffer() {
    const offer = new Container();
    const film = UIIcons.video(20);
    film.position.set(0, -10);
    const title = faceText(14);
    title.anchor.set(0, 0.5);
    title.position.set(24, 0);
    title.text = '+5 ';
    const gemSize = 10;
    const gemIcon = UIUtils.createGemIcon(gemSize);
    gemIcon.position.set(24 + title.width + gemSize, 0);
    offer.addChild(film, title, gemIcon);
    offer.pivot.set((24 + title.width + gemSize * 2) / 2, 0);
    offer.position.set(TEXT_X, 25);
    return offer;
  }

  _hasPair() {
    if (!this.grid) return true;
    const seen = new Set();
    return this.grid.slots.some((cat) => {
      if (!cat || cat.level >= CONFIG.MAX_CAT_LEVEL) return false;
      if (seen.has(cat.level)) return true;
      seen.add(cat.level);
      return false;
    });
  }

  // Зовут раз в секунду и на каждое слияние: перерисовываем, только если видимое изменилось.
  updateLabel() {
    if (!this._line) return;
    const owned = vault.has('auto');
    const rich = Boolean(owned || (this.economy && this.economy.gems >= 5));
    const state = !rich ? 'ad' : !this._hasPair() ? 'nopair' : owned ? 'free' : 'paid';
    if (this._labelKey === state) return;
    this._labelKey = state;

    this._bodyOn.visible = state === 'free' || state === 'paid';
    this._bodyOff.visible = state === 'nopair';
    this._bodyAd.visible = state === 'ad';
    dimArt(this._art, this._btnText, state === 'nopair');

    this._btnText.text = state === 'ad' ? '' : 'Соединить';
    this._adOffer.visible = state === 'ad';
    this._gemPrice.visible = state === 'paid';
    if (state === 'paid') this._gemPrice.setPrice('5');
    this._line.visible = state === 'free' || state === 'nopair';
    this._line.text = state === 'nopair' ? 'нет пар' : 'бесплатно';
    this._line.style.fill = state === 'nopair' ? REASON_COLOR : '#ffffff';
  }

  async _handleClick() {
    const GEM_COST = vault.has('auto') ? 0 : 5;

    // 1. Если у игрока ХВАТАЕТ гемов (gems >= 5) -> списываем 5 гемов и соединяем!
    if (this.economy && this.economy.gems >= GEM_COST) {
      const mergesDone = await this.onTriggerAutoMerge();

      if (mergesDone > 0) {
        try {
          if (GEM_COST) this.economy.spendGems(GEM_COST);
          this._showWarning(GEM_COST
            ? `−${UIUtils.formatRubies(GEM_COST)} (Слито ${mergesDone} пар!)`
            : `Слито ${mergesDone} пар!`);
        } catch (e) {
          this._showWarning('Мало рубинов!');
          eventTracker.trackActionBlocked('no_rubies', {
            context: 'auto_merge',
            cost: GEM_COST,
            balance: this.economy ? Number(this.economy.gems) || 0 : 0
          });
          return;
        }
      } else {
        this._showWarning('Нет пар для слияния!');
        eventTracker.trackActionBlocked('no_pairs', { context: 'auto_merge' });
        this.updateLabel();
        return;
      }

      try {
        await storageService.persistCurrency({
          coins: this.economy ? this.economy.coins : undefined,
          gems: this.economy ? this.economy.gems : undefined,
          totalCatsBought: this.economy ? this.economy.totalCatsBought : undefined
        });
      } catch (err) {
        console.error('Ошибка автосохранения гемов:', err);
      }
      this.updateLabel();
      return;
    }

    // 2. Если рубинов не хватает — сначала магазин, рядом реклама
    if (this.onRescue()) return;
    const appStage = (this.app && this.app.stage) ? this.app.stage : (window.game && window.game.app ? window.game.app.stage : this.parent);
    if (appStage) {
      appStage.sortableChildren = true;
      const choice = new OutOfRubiesModal(this.app, {
        onBuy: () => this.onOpenShop(),
        onWatchAd: () => {
          const modal = new AdModal(this.app, this.economy, () => {
            this.updateLabel();
          }, 5, 'Получение рубинов через:');
          modal.zIndex = 9999999;
          appStage.addChild(modal);
        }
      });
      appStage.addChild(choice);
    }
  }

  destroy(options) {
    if (this._timerInterval) {
      clearInterval(this._timerInterval);
      this._timerInterval = null;
    }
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

export default AutoMergeButton;
