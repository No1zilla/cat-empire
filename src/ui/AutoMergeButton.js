import { addButtonArt, TEXT_SHIFT } from '../utils/art.js';
import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { AdModal } from './AdModal.js';
import { OutOfRubiesModal } from './OutOfRubiesModal.js';
import { UIUtils } from '../utils/UIUtils.js';
import { ACTION_BTN_W, ACTION_BTN_H } from './actionRowLayout.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { storageService } from '../services/StorageService.js';
import { vault } from '../game/Vault.js';

/**
 * Объёмная кнопка бустера «⚡ Соединить все» с анимацией нажатия и градиентом
 */
export class AutoMergeButton extends Container {
  constructor(app, economy, onTriggerAutoMerge, onOpenShop, onRescue) {
    super();
    this.app = app;
    this.economy = economy;
    this.onTriggerAutoMerge = onTriggerAutoMerge || (async () => {});
    this.onOpenShop = onOpenShop || (() => {});
    this.onRescue = onRescue || (() => false);

    this._btnBg = null;
    this._shadowBg = null;
    this._btnText = null;
    this._subText = null;
    this._subContainer = null;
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

    // 1. Нижняя объёмная тень
    this._shadowBg = new Graphics();
    this._shadowBg.roundRect(0, 4, btnWidth, btnHeight, 14);
    this._shadowBg.fill(0x6c3483);
    this._innerContainer.addChild(this._shadowBg);

    // 2. Фон кнопки (Фиолетовый нативный градиент Рекламы VK)
    this._btnBg = new Graphics();
    this._btnBg.roundRect(0, 0, btnWidth, btnHeight, 14);
    this._btnBg.fill(0x8e44ad);
    this._btnBg.stroke({ color: '#ffffff', alpha: 0.6, width: 2 });
    this._innerContainer.addChild(this._btnBg);

    // 3. Блик
    const shine = new Graphics();
    shine.roundRect(2, 2, btnWidth - 4, 18, 10);
    shine.fill({ color: 0xffffff, alpha: 0.22 });
    this._innerContainer.addChild(shine);

    // 4. Текст кнопки "Соединить"
    const titleStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 13,
      fontWeight: 'bold',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#000000', alpha: 0.5, blur: 3, distance: 1 }
    });

    this._btnText = new Text({ text: 'Соединить', style: titleStyle });
    this._btnText.anchor.set(0.5, 0);
    this._btnText.position.set(btnWidth / 2 + TEXT_SHIFT, 6);
    this._innerContainer.addChild(this._btnText);

    // 5. Подтекст «5» + рубин, без голубого 💎
    this._subContainer = new Container();

    const subStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 13,
      fontWeight: 'bold',
      fill: '#ffffff',
      dropShadow: { color: '#000000', alpha: 0.7, blur: 2, distance: 1 }
    });

    this._subText = new Text({ text: '5', style: subStyle });
    this._subText.anchor.set(0, 0.5);
    this._subText.position.set(0, 0);

    const gemSize = 9;
    const gemIcon = UIUtils.createGemIcon(gemSize);
    const gap = 4;
    gemIcon.position.set(this._subText.width + gap + gemSize, 0);

    this._subContainer.addChild(this._subText);
    this._subContainer.addChild(gemIcon);

    const totalSubWidth = this._subText.width + gap + (gemSize * 2);
    this._subContainer.pivot.set(totalSubWidth / 2, 0);
    this._subContainer.position.set(btnWidth / 2 + TEXT_SHIFT, 33);
    this._innerContainer.addChild(this._subContainer);

    addButtonArt(this._innerContainer, 'icon_bolt');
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

  _paintBg(color, shade, strokeAlpha) {
    this._shadowBg?.clear().roundRect(0, 4, ACTION_BTN_W, ACTION_BTN_H, 14).fill(shade);
    this._btnBg?.clear().roundRect(0, 0, ACTION_BTN_W, ACTION_BTN_H, 14).fill(color)
      .stroke({ color: '#ffffff', alpha: strokeAlpha, width: 2 });
  }

  updateLabel() {
    if (!this._subContainer) return;
    const btnWidth = ACTION_BTN_W;
    const owned = vault.has('auto');
    const hasEnoughGems = Boolean(owned || (this.economy && this.economy.gems >= 5));
    const key = `${owned}|${hasEnoughGems}`;
    if (this._labelKey === key) return;
    this._labelKey = key;

    this._subContainer.removeChildren().forEach((c) => c.destroy({ children: true }));

    const subStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 12,
      fontWeight: 'bold',
      fill: '#ffffff',
      dropShadow: { color: '#000000', alpha: 0.7, blur: 2, distance: 1 }
    });

    if (hasEnoughGems) {
      if (this._btnText) {
        this._btnText.text = 'Соединить';
        this._btnText.style.fontSize = 13;
        this._btnText.position.set(btnWidth / 2 + TEXT_SHIFT, 6);
      }
      this._paintBg(0x8e44ad, 0x6c3483, 0.6);

      const textObj = new Text({ text: owned ? 'бесплатно' : '5', style: subStyle });
      textObj.anchor.set(0, 0.5);
      textObj.position.set(0, 0);

      const gemSize = 9;
      const gemIcon = UIUtils.createGemIcon(gemSize);
      const gap = 4;
      gemIcon.position.set(textObj.width + gap + gemSize, 0);
      gemIcon.visible = !owned;

      this._subContainer.addChild(textObj);
      this._subContainer.addChild(gemIcon);

      const totalSubWidth = owned ? textObj.width : textObj.width + gap + (gemSize * 2);
      this._subContainer.pivot.set(totalSubWidth / 2, 0);
      this._subContainer.position.set(btnWidth / 2 + TEXT_SHIFT, 33);
    } else {
      if (this._btnText) {
        this._btnText.text = '';
      }
      this._paintBg(0x2ecc71, 0x1e8449, 0.8);

      this._subContainer.removeChildren().forEach((c) => c.destroy({ children: true }));

      const btnStyle = new TextStyle({
        fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
        fontSize: 15,
        fontWeight: 'bold',
        fill: '#ffffff',
        dropShadow: { color: '#000000', alpha: 0.5, blur: 3, distance: 1 }
      });

      const titleObj = new Text({ text: '🎬 +5 ', style: btnStyle });
      titleObj.anchor.set(0, 0.5);
      titleObj.position.set(0, 0);

      const gemSize = 10;
      const gemIcon = UIUtils.createGemIcon(gemSize);
      gemIcon.position.set(titleObj.width + gemSize, 0);

      this._subContainer.addChild(titleObj);
      this._subContainer.addChild(gemIcon);

      const totalWidth = titleObj.width + (gemSize * 2);
      this._subContainer.pivot.set(totalWidth / 2, 0);
      this._subContainer.position.set(btnWidth / 2 + TEXT_SHIFT, 25);
    }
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
            ? `−${UIUtils.formatRubies(GEM_COST)} (Слито ${mergesDone} пар!) ⚡`
            : `Слито ${mergesDone} пар! ⚡`);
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
        this._showWarning('Нет пар для слияния! 🚫');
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
