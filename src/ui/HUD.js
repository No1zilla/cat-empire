import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { UIUtils } from '../utils/UIUtils.js';
import { TOKENS } from '../styles/design-tokens.js';
import { getPlatform } from '../platform/index.js';
import { gameTextStyle } from '../utils/PaintedUI.js';
import { artSprite } from '../utils/art.js';
import UIIcons from '../utils/UIIcons.js';

/**
 * Премиальный HUD AAA-уровня с подключением TOKENS (TASK-047)
 */
export class HUD extends Container {
  constructor(app, onOpenCollection, onOpenMenu, extra = {}) {
    super();
    this.app = app;
    this.onOpenCollection = onOpenCollection || (() => {});
    this.onOpenMenu = onOpenMenu || (() => {});
    this.onOpenShop = extra.onOpenShop || (() => {});
    this.onWatchRubyAd = extra.onWatchRubyAd || (() => {});
    this._coinsText = null;
    this._gemsText = null;
    this._ipsText = null;
    this._gemIcon = null;

    this._draw();
  }

  _draw() {
    this.removeChildren();
    const hudWidth = CONFIG.GAME_WIDTH || 410;
    const hudHeight = 54;

    // 1. Главная плашка шапки (использование токена background)
    // TASK-120: шапка больше не полоса поверх мира — чипы висят прямо на небе.
    // Сплошная плашка резала сцену пополам и возвращала ощущение «интерфейс
    // поверх пустоты».
    const bg = new Graphics();
    bg.rect(0, 0, hudWidth, hudHeight);
    bg.fill({ color: 0xffffff, alpha: 0 });
    this.addChild(bg);

    const capH = 34;
    const capY = 10;
    const capRadius = TOKENS.radii.hud || 14;
    const font = CONFIG.FONT_FAMILY || 'Fredoka, sans-serif';
    const panelFill = 0x3a2a77; // бархат, как поле
    const panelStroke = 0xf0b843;
    const gemsFill = parseInt(TOKENS.colors.gems.replace('#', '0x'));

    const createChip = (x, y, w, h, fill, stroke, strokeAlpha = 1) => {
      const chip = new Container();
      chip.position.set(x, y);

      const plate = new Graphics();
      plate.roundRect(0, 3, w, h, capRadius).fill({ color: 0x1a0c33, alpha: 0.35 });
      plate.roundRect(0, 0, w, h, capRadius).fill(fill);
      plate.roundRect(1, 1, w - 2, h - 2, capRadius - 1).stroke({ color: stroke, width: 2, alpha: strokeAlpha });
      plate.roundRect(3, 3, w - 6, 11, 8).fill({ color: 0xffffff, alpha: 0.12 });
      chip.addChild(plate);

      return chip;
    };

    // 6px поля + 6px щели: 104 + 62 + 56 + 88 + 64 = 374, всего 410
    const cap1X = 6;
    const cap1W = 104;

    const cap2X = 116;
    const cap2W = 62;

    const plus5X = 184;
    const plus5W = 56;

    const cap3X = 246;
    const cap3W = 88;

    const menuBtnX = 340;
    const menuBtnW = 64;

    this._cap1X = cap1X;
    this._cap1W = cap1W;

    // 2. КАПСУЛА 1: Монеты
    this.addChild(createChip(cap1X, capY, cap1W, capH, panelFill, panelStroke));

    this._coinIcon = artSprite('icon_coin', 24) || UIUtils.createCoinIcon(10);
    this.addChild(this._coinIcon);

    const coinsStyle = new TextStyle({
      fontFamily: font,
      fontSize: 14,
      fontWeight: '900',
      fill: '#ffffff',
      stroke: { color: 0x1c0f3d, width: 2.0, join: 'round' },
      dropShadow: { color: '#000000', alpha: 0.6, blur: 2, distance: 1 }
    });
    this._coinsText = new Text({ text: '100', style: coinsStyle });
    this._coinsText.anchor.set(0, 0.5);
    this.addChild(this._coinsText);
    this._repositionCoinContent();

    // 3. КАПСУЛА 2: Рубины
    this.addChild(createChip(cap2X, capY, cap2W, capH, panelFill, panelStroke));

    this._gemIcon = artSprite('icon_ruby', 24) || UIUtils.createGemIcon(10);
    this.addChild(this._gemIcon);

    const gemsStyle = new TextStyle({
      fontFamily: font,
      fontSize: 14,
      fontWeight: '900',
      fill: '#ffffff',
      stroke: { color: 0x1c0f3d, width: 2.0, join: 'round' },
      dropShadow: { color: '#000000', alpha: 0.6, blur: 2, distance: 1 }
    });
    this._gemsText = new Text({ text: '10', style: gemsStyle });
    this._gemsText.anchor.set(0, 0.5);
    this.addChild(this._gemsText);

    this._cap2X = cap2X;
    this._cap2W = cap2W;
    this._repositionGemContent();

    const gemHit = new Container();
    gemHit.label = 'Рубины в шапке';
    gemHit.eventMode = 'static';
    gemHit.cursor = 'pointer';
    gemHit.hitArea = new Rectangle(cap2X, capY, cap2W, capH);
    gemHit.on('pointertap', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      this.onOpenShop();
    });
    this.addChild(gemHit);

    // Чип «ролик → +5 рубинов». Без рекламы он ведёт в никуда, поэтому
    // просто не рисуется: пустая кнопка в шапке дороже, чем её отсутствие.
    const adsAvailable = getPlatform().capabilities.ads;
    const plus5 = adsAvailable ? createChip(plus5X, capY, plus5W, capH, gemsFill, 0xffffff, 0.4) : null;
    if (plus5) {
    plus5.eventMode = 'static';
    plus5.cursor = 'pointer';
    plus5.hitArea = new Rectangle(0, 0, plus5W, capH);
    const plusText = new Text({
      text: '+5',
      style: new TextStyle({
        fontFamily: font,
        fontSize: 13,
        fontWeight: '900',
        fill: '#ffffff',
      stroke: { color: 0x1c0f3d, width: 2.2, join: 'round' },
        dropShadow: { color: '#000000', alpha: 0.55, blur: 2, distance: 1 }
      })
    });
    plusText.anchor.set(0.5);
    plusText.position.set(27.5, capH / 2);
    const film = UIIcons.video(15);
    film.position.set(3, capH / 2 - 7.5);
    // Без камня «+5» читается как что угодно. Светлый кружок — чтобы рубин не тонул в розовом.
    const halo = new Graphics();
    halo.circle(plus5W - 10, capH / 2, 8.5).fill({ color: 0xffffff, alpha: 0.92 });
    const ruby = artSprite('icon_ruby', 16) || UIUtils.createGemIcon(6);
    ruby.position.set(plus5W - 10, capH / 2);
    plus5.addChild(plusText, film, halo, ruby);
    plus5.on('pointertap', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      this.onWatchRubyAd();
    });
    this.addChild(plus5);
    }

    // 4. КАПСУЛА 3: Доход в секунду
    this.addChild(createChip(cap3X, capY, cap3W, capH, panelFill, panelStroke));

    const ipsStyle = new TextStyle({
      fontFamily: font,
      fontSize: 13,
      fontWeight: '900',
      fill: '#ffffff',
      stroke: { color: 0x1c0f3d, width: 1.8, join: 'round' },
      dropShadow: { color: '#000000', alpha: 0.6, blur: 2, distance: 1 }
    });
    this._ipsText = new Text({ text: '+0/сек', style: ipsStyle });
    this._ipsText.anchor.set(0.5, 0.5);
    this._ipsText.position.set(cap3X + cap3W / 2, capY + capH / 2);
    this.addChild(this._ipsText);
    this._cap3W = cap3W;

    // 5. КНОПКА «🐾» Меню (auto-positioned)
    const menuBtnContainer = createChip(menuBtnX, capY, menuBtnW, capH, 0x8b5cf6, panelStroke);

    const burger = UIIcons.menu(24);
    burger.position.set(menuBtnW / 2 - 12, capH / 2 - 12);
    menuBtnContainer.addChild(burger);

    menuBtnContainer.label = 'Меню';
    menuBtnContainer.eventMode = 'static';
    menuBtnContainer.cursor = 'pointer';
    menuBtnContainer.hitArea = new Rectangle(0, 0, menuBtnW, capH);

    let lastMenuTapTime = 0;
    const handleMenuTrigger = (e) => {
      const now = Date.now();
      if (now - lastMenuTapTime < 300) return;
      lastMenuTapTime = now;

      if (e) {
        if (typeof e.stopPropagation === 'function') e.stopPropagation();
        if (typeof e.preventDefault === 'function') e.preventDefault();
      }
      menuBtnContainer.alpha = 0.6;
      setTimeout(() => {
        if (!menuBtnContainer.destroyed) menuBtnContainer.alpha = 1.0;
      }, 120);

      console.log('🐾 [HUD ARCHITECTURE] Menu button triggered!');
      this.onOpenMenu();
    };

    menuBtnContainer.on('pointertap', handleMenuTrigger);
    menuBtnContainer.on('pointerdown', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    });

    this.addChild(menuBtnContainer);
  }

  showMenuOverlay() {}
  hideMenuOverlay() {}

  _formatShortNumber(num) {
    return UIUtils.formatNumber(num);
  }

  _repositionCoinContent() {
    if (!this._coinsText || !this._coinIcon) return;
    const cap1X = this._cap1X || 10;
    const cap1W = this._cap1W || 126;
    const capY = 10;
    const capH = 34;

    const iconW = 14;
    const gap = 4;
    const totalW = iconW + gap + this._coinsText.width;
    const startX = cap1X + Math.max(6, (cap1W - totalW) / 2);

    this._coinIcon.position.set(startX + iconW / 2, capY + capH / 2);
    this._coinsText.position.set(startX + iconW + gap, capY + capH / 2);
  }

  _repositionGemContent() {
    if (!this._gemsText || !this._gemIcon) return;
    const cap2W = this._cap2W || 60;
    const cap2X = this._cap2X || 145;
    const capY = 10;
    const capH = 34;

    const iconW = 14;
    const gap = 4;
    const totalW = iconW + gap + this._gemsText.width;
    const startX = cap2X + Math.max(6, (cap2W - totalW) / 2);

    this._gemIcon.position.set(startX + iconW / 2, capY + capH / 2);
    this._gemsText.position.set(startX + iconW + gap, capY + capH / 2);
  }

  update(coins, gems, incomePerSecond) {
    if (this._coinsText) {
      this._coinsText.text = this._formatShortNumber(coins);
      this._repositionCoinContent();
    }
    if (this._gemsText) {
      this._gemsText.text = String(gems || 0);
      this._repositionGemContent();
    }
    if (this._ipsText) {
      this._ipsText.text = `+${this._formatShortNumber(incomePerSecond)}/сек`;
      // Длинное число ужимается, а не вылезает из капсулы.
      this._ipsText.scale.set(1);
      if (this._ipsText.width > this._cap3W - 8) this._ipsText.scale.set((this._cap3W - 8) / this._ipsText.width);
    }
  }
}