import { Container, Graphics, Text, TextStyle, Sprite } from 'pixi.js';
import { CONFIG } from '../config.js';
import { getPlatform } from '../platform/index.js';
import { isAdUserClosed } from '../api/vkAds.js';
import { getCatTexture } from '../utils/catTextures.js';
import { UIUtils } from '../utils/UIUtils.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { isDesktopVK } from '../services/PlatformService.js';
import { storageService } from '../services/StorageService.js';
import { watchAd } from '../game/rewards.js';
import { vault } from '../game/Vault.js';
import { card, catPic, label } from './kit.js';

/**
 * Всплывающее модальное окно с полноценным 60 FPS анимированным рекламным видеоплеером VK
 */
/**
 * Каким должен быть ролик на этой платформе.
 *
 * Развилка стоит отдельно и экспортируется, потому что цена ошибки здесь —
 * бесплатные рубины: симулятор ролика ВЫДАЁТ награду, и на живой платформе без
 * настроенной рекламы он превращает кнопку «+5» в печатный станок.
 *
 * @returns {'native'|'simulator'|'refuse'}
 */
export function resolveAdMode(platform) {
  if (!platform) return 'refuse';
  if (platform.capabilities && platform.capabilities.ads) return 'native';
  // Симулятор — только когда платформы нет вообще: локальная разработка в браузере.
  if (platform.id === 'standalone') return 'simulator';
  return 'refuse';
}

export class AdModal extends Container {
  constructor(app, economy, onRewardGranted, rewardGems = 5, customTitle = null, skipShopFallback = false) {
    super();
    this.app = app;
    this.economy = economy;
    this.onRewardGranted = onRewardGranted || (() => {});
    this.rewardGems = rewardGems;
    this.customTitle = customTitle;
    this.skipShopFallback = Boolean(skipShopFallback);
    this.adType = customTitle && customTitle.includes('Заполнение')
      ? 'fill_free'
      : (customTitle && customTitle.includes('Бустер')
        ? 'income_booster'
        : (rewardGems === 0 ? 'auto_merge' : 'reward_gems'));
    this._interval = null;
    this._startTime = Date.now();
    this._isClosed = false;

    this.eventMode = 'static';
    this.sortableChildren = true;

    eventTracker.trackAdRequested(this.adType);

    // TASK-110: спрашиваем платформу, а не ищем window.vkBridge. В VK за этим
    // нативная реклама, в Telegram будет Adsgram — модалка про это знать не должна.
    const platform = getPlatform();
    const mode = vault.has('noads') ? 'native' : resolveAdMode(platform);
    if (mode === 'native') {
      this._drawAdLoadingHint();
      this._startPlatformAd();
    } else if (mode === 'simulator') {
      // Локальная разработка без платформы: рисуем симулятор ролика, чтобы можно
      // было пройти сценарий целиком.
      eventTracker.trackAdShown(this.adType, true);
      this._drawOverlayShield();
      this._drawInstantCloseButton();
      this._startSimulatorVideoPlayer();
    } else {
      // Живая платформа, но реклама не настроена (Telegram без блока Adsgram).
      // Симулятор здесь недопустим: он ВЫДАЁТ награду, то есть печатает рубины
      // нажатием кнопки. Честно закрываемся без выдачи.
      this._refuseWithoutAds();
    }
  }

  /** Рекламы на этой платформе нет: ничего не выдаём и говорим об этом прямо. */
  _refuseWithoutAds() {
    eventTracker.trackAdFailed(this.adType, 'ADS_NOT_CONFIGURED');
    const stage = (this.app && this.app.stage)
      ? this.app.stage
      : (this.parent || (window.game && window.game.app ? window.game.app.stage : null));
    this._close();
    if (stage) UIUtils.showToast(stage, 'Ролики сюда ещё не завезли');
  }

  _drawAdLoadingHint() {
    const W = CONFIG.GAME_WIDTH || 375;
    const H = CONFIG.GAME_HEIGHT || 667;

    const overlay = new Graphics();
    overlay.rect(0, 0, W, H).fill({ color: 0x1a0b2e, alpha: 0.72 });
    overlay.eventMode = 'static';
    overlay.zIndex = 1;
    this.addChild(overlay);

    const desk = isDesktopVK();
    const plate = card(300, desk ? 236 : 210, { highlight: false });
    plate.position.set(W / 2 - 150, H / 2 - 150);
    plate.zIndex = 2;
    this.addChild(plate);
    const cat = catPic(2, 120);
    if (cat) {
      cat.position.set(W / 2, H / 2 - 82);
      cat.zIndex = 2;
      this.addChild(cat);
      const started = performance.now();
      const bounce = () => {
        if (cat.destroyed) return;
        const t = (performance.now() - started) / 260;
        cat.y = H / 2 - 82 - Math.abs(Math.sin(t)) * 14;
        cat.rotation = Math.sin(t) * 0.08;
        requestAnimationFrame(bounce);
      };
      bounce();
    }
    const hint = label(desk ? 'Сейчас будет ролик…\nНа компьютере он на весь экран' : 'Сейчас будет ролик…', { size: 17, align: 'center', wrap: 270 });
    hint.anchor.set(0.5, 0);
    hint.position.set(W / 2, H / 2 - 4);
    hint.zIndex = 2;
    this.addChild(hint);

    // Площадка может не ответить вовсе: не держим игрока взаперти. Досмотрит позже — награда всё равно придёт.
    setTimeout(() => {
      if (this.destroyed) return;
      const skip = UIUtils.createButton(W / 2 - 80, H / 2 + (desk ? 104 : 78), 160, 44, 'Не ждать', 0xb08d68, () => {
        this._hidden = true;
        this.visible = false;
      });
      skip.zIndex = 3;
      this.addChild(skip);
    }, 6000);
  }

  /** Ролика нет — не раздаём рубины за так, а открываем лавку: там они продаются. */
  _openShopFallback(reason, extra = {}) {
    console.log('🎬 Реклама недоступна.', reason);
    eventTracker.trackAdFailed(this.adType, reason || 'ads_unavailable', extra);
    const stage = (this.app && this.app.stage)
      ? this.app.stage
      : (this.parent || (window.game && window.game.app ? window.game.app.stage : null));
    this._close();
    if (this.skipShopFallback) {
      if (stage) UIUtils.showToast(stage, 'Идол не видит снов. Зайди с телефона');
      return;
    }
    window.game?.showRubyShop?.('ad_unavailable', 'rubies');
    if (stage) UIUtils.showToast(stage, 'Ролика сейчас нет');
  }

  async _startPlatformAd() {
    console.log('🎬 Запуск рекламы платформы...');
    try {
      const realAdRes = await watchAd();
      if (this._isClosed) return;

      if (realAdRes && realAdRes.success) {
        console.log('✅ Ролик досмотрен:', realAdRes.format || 'unknown');
        // check_said_no=true при успехе = предпроверка соврала (TASK-083)
        eventTracker.trackAdShown(this.adType, false, {
          format: realAdRes.format || '',
          check_said_no: Boolean(realAdRes.check_said_no)
        });
        eventTracker.trackAdCompleted(this.adType, this.rewardGems);

        if (this.economy && this.rewardGems > 0) {
          this.economy.addGems(this.rewardGems);
          try { await storageService.persistCurrency({ gems: this.economy.gems }); } catch (err) {}
        }
        const stage = this.app && this.app.stage;
        const late = this._hidden;
        this._close();
        if (late && stage) UIUtils.showToast(stage, `+${UIUtils.formatRubies(this.rewardGems)} за ролик`);
        if (typeof this.onRewardGranted === 'function') {
          this.onRewardGranted();
        }
      } else if (this._hidden) {
        this._close();
      } else if (realAdRes && isAdUserClosed(realAdRes.reason)) {
        console.log('🎬 Нативная реклама VK закрыта пользователем:', realAdRes);
        eventTracker.trackAdSkipped(this.adType, {
          error_reason: realAdRes.reason,
          format: realAdRes.format || ''
        });
        this._close();
      } else {
        this._openShopFallback(
          realAdRes ? realAdRes.reason : 'ads_unavailable',
          {
            format: realAdRes && realAdRes.format ? realAdRes.format : '',
            check_said_no: Boolean(realAdRes && realAdRes.check_said_no)
          }
        );
      }
    } catch (e) {
      console.warn('⚠️ Ошибка нативной рекламы VK:', e);
      // Симулятор выдаёт награду, на живой площадке ему не место.
      this._openShopFallback(e && e.message ? e.message : 'native_ad_error');
    }
  }

  // Защитный экранирующий оверлей — закрывает окно при тапе по фону через 1сек
  _drawOverlayShield() {
    const W = CONFIG.GAME_WIDTH || 375;
    const H = CONFIG.GAME_HEIGHT || 667;

    const overlay = new Graphics();
    overlay.rect(0, 0, W, H);
    overlay.fill({ color: 0x07040d, alpha: 0.94 });
    overlay.eventMode = 'static';
    overlay.zIndex = 1;

    const handleTap = (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      if (Date.now() - (this._startTime || 0) > 1000) {
        console.log('🔴 AdModal: Закрытие по тапу на фон');
        this._close();
      }
    };

    overlay.on('pointertap', handleTap);
    overlay.on('tap', handleTap);
    overlay.on('click', handleTap);

    this.addChild(overlay);
  }

  // Мгновенная неубиваемая 3D кнопка «Закрыть ✕» (44x44px) на самом верхнем слое zIndex 999999
  _drawInstantCloseButton() {
    const W = CONFIG.GAME_WIDTH || 375;
    const H = CONFIG.GAME_HEIGHT || 667;

    const screenW = 340;
    const screenH = 260;
    const screenX = (W - screenW) / 2;
    const screenY = (H - screenH) / 2 - 20;

    const closeBtnContainer = new Container();
    closeBtnContainer.position.set(screenX + screenW - 14, screenY + 14);

    const closeBtnShadow = new Graphics();
    closeBtnShadow.circle(0, 3, 20);
    closeBtnShadow.fill(0x78281f);

    const closeBtnBg = new Graphics();
    closeBtnBg.circle(0, 0, 20);
    closeBtnBg.fill(0xe74c3c);
    closeBtnBg.stroke({ color: '#ffffff', alpha: 0.9, width: 2 });

    const closeStyle = new TextStyle({
      fontSize: 16,
      fontWeight: 'bold',
      fill: '#ffffff',
      dropShadow: { color: '#000000', alpha: 0.5, blur: 2 }
    });
    const closeText = new Text({ text: '✕', style: closeStyle });
    closeText.anchor.set(0.5, 0.5);

    closeBtnContainer.addChild(closeBtnShadow);
    closeBtnContainer.addChild(closeBtnBg);
    closeBtnContainer.addChild(closeText);

    closeBtnContainer.eventMode = 'static';
    closeBtnContainer.cursor = 'pointer';
    closeBtnContainer.zIndex = 999999;

    const triggerClose = (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      console.log('🔴 AdModal: Закрытие по гарантированной кнопке ✕!');
      this._close();
    };

    closeBtnContainer.on('pointertap', triggerClose);
    closeBtnContainer.on('pointerdown', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    });

    this.addChild(closeBtnContainer);
  }

  async _startSimulatorVideoPlayer() {

    // 2. Если нативная реклама недоступна или превысила таймаут 2с — запускаем плеер-симулятор
    const W = CONFIG.GAME_WIDTH || 375;
    const H = CONFIG.GAME_HEIGHT || 667;

    // Рамка экрана видеоплеера
    const screenW = 340;
    const screenH = 260;
    const screenX = (W - screenW) / 2;
    const screenY = (H - screenH) / 2 - 20;

    const screenBox = new Graphics();
    screenBox.roundRect(screenX, screenY, screenW, screenH, 16);
    screenBox.fill(0x110b29);
    screenBox.stroke({ color: 0xffd700, width: 2.5 });
    screenBox.zIndex = 10;
    this.addChild(screenBox);

    // Динамический сцен-контейнер рекламного видеоролика
    const videoScene = new Container();
    
    // Внутренняя маска видеоэкрана
    const videoMask = new Graphics();
    videoMask.roundRect(screenX + 2, screenY + 2, screenW - 4, screenH - 4, 14);
    videoMask.fill(0xffffff);
    videoScene.mask = videoMask;
    this.addChild(videoMask);
    this.addChild(videoScene);

    // Фон видеоклипа (Динамический неоновый градиент)
    const adBg = new Graphics();
    videoScene.addChild(adBg);

    // Знак [ LIVE AD ▶ ]
    const liveBadgeBg = new Graphics();
    liveBadgeBg.roundRect(screenX + 12, screenY + 12, 90, 24, 6);
    liveBadgeBg.fill({ color: 0xe74c3c, alpha: 0.9 });
    videoScene.addChild(liveBadgeBg);

    const liveBadgeStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 11,
      fontWeight: 'bold',
      fill: '#ffffff'
    });
    const liveBadge = new Text({ text: 'РЕКЛАМА', style: liveBadgeStyle });
    liveBadge.position.set(screenX + 22, screenY + 16);
    videoScene.addChild(liveBadge);

    // Главный персонаж рекламного видеоролика (Танцующий кот Lvl 2)
    const catTex = getCatTexture(2) || getCatTexture(1);
    let catSprite = null;
    if (catTex) {
      catSprite = new Sprite(catTex);
      catSprite.anchor.set(0.5, 0.5);
      catSprite.width = 80;
      catSprite.height = 80;
      catSprite.position.set(W / 2, screenY + 110);
      videoScene.addChild(catSprite);
    }

    // Текст рекламы VK Games Commercial
    const bannerStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 15,
      fontWeight: '900',
      fill: '#ffffff',
      align: 'center',
      dropShadow: { color: '#000000', alpha: 0.8, blur: 4, distance: 2 }
    });
    const bannerText = new Text({ text: 'ИМПЕРИЯ КОТИКОВ', style: bannerStyle });
    bannerText.anchor.set(0.5, 0.5);
    bannerText.position.set(W / 2, screenY + 180);
    videoScene.addChild(bannerText);

    // Летающие сверкающие гемы 💎 в видеоклипе
    const gems = [];
    for (let i = 0; i < 6; i++) {
      const gem = UIUtils.createGemIcon(12);
      gem.x = screenX + 30 + Math.random() * (screenW - 60);
      gem.y = screenY + 40 + Math.random() * (screenH - 80);
      gem.speedY = 1.5 + Math.random() * 2;
      videoScene.addChild(gem);
      gems.push(gem);
    }

    // 60 FPS Рендер-анимация роликового видеоплеера
    let frame = 0;
    const animVideo = () => {
      frame++;
      adBg.clear();
      adBg.rect(screenX, screenY, screenW, screenH);
      const color1 = 0x110b29;
      const color2 = 0x241147;
      adBg.fill(frame % 30 < 15 ? color1 : color2);

      if (catSprite) {
        catSprite.y = screenY + 110 + Math.sin(frame * 0.15) * 12;
        catSprite.rotation = Math.sin(frame * 0.1) * 0.15;
        catSprite.scale.set(1.0 + Math.sin(frame * 0.2) * 0.08);
      }

      gems.forEach((gem) => {
        gem.y += gem.speedY;
        if (gem.y > screenY + screenH - 20) {
          gem.y = screenY + 30;
          gem.x = screenX + 30 + Math.random() * (screenW - 60);
        }
      });
    };

    // Нижняя плашка отсчета
    let secondsLeft = 5;
    const timerStyle = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 14,
      fontWeight: 'bold',
      fill: '#ffd700',
      align: 'center'
    });
    const timerLabel = this.customTitle ? this.customTitle : (this.rewardGems > 0 ? 'Вознаграждение через:' : 'Авто-соединение через:');
    const timerText = new Text({ text: `${timerLabel} ${secondsLeft} сек`, style: timerStyle });
    timerText.anchor.set(0.5, 0);
    timerText.position.set(W / 2, screenY + screenH + 16);
    this.addChild(timerText);

    // Прогресс-бар
    const barW = 280;
    const barH = 12;
    const barX = (W - barW) / 2;
    const barY = screenY + screenH + 46;

    const barBg = new Graphics();
    barBg.roundRect(barX, barY, barW, barH, 6);
    barBg.fill(0x1a1236);
    this.addChild(barBg);

    const barFill = new Graphics();
    this.addChild(barFill);

    const updateFill = (pct) => {
      barFill.clear();
      if (pct > 0) {
        barFill.roundRect(barX, barY, barW * pct, barH, 6);
        barFill.fill(0x2ecc71);
      }
    };

    updateFill(0.05);

    const totalDuration = 5;
    const startTime = Date.now();

    this._interval = setInterval(async () => {
      animVideo();

      const elapsed = (Date.now() - startTime) / 1000;
      const progress = Math.min(1.0, elapsed / totalDuration);
      secondsLeft = Math.max(0, Math.ceil(totalDuration - elapsed));

      if (this.customTitle) {
        timerText.text = secondsLeft > 0 ? `${this.customTitle} ${secondsLeft} сек` : 'Заполняем котиками...';
      } else if (this.rewardGems > 0) {
        timerText.text = secondsLeft > 0 ? `Вознаграждение через: ${secondsLeft} сек` : 'Начисляем награду...';
      } else {
        timerText.text = secondsLeft > 0 ? `Авто-соединение через: ${secondsLeft} сек` : 'Соединяем котиков...';
      }
      updateFill(progress);

      if (progress >= 1.0) {
        clearInterval(this._interval);
        this._interval = null;

        eventTracker.trackAdCompleted(this.adType, this.rewardGems);

        if (this.economy && this.rewardGems > 0) {
          this.economy.addGems(this.rewardGems);
          try { await storageService.persistCurrency({ gems: this.economy.gems }); } catch (err) {}
        }

        setTimeout(() => {
          this._close();
          if (typeof this.onRewardGranted === 'function') {
            this.onRewardGranted();
          }
        }, 500);
      }
    }, 1000 / 30);
    // Аварийный страховочный таймер: максимум 6.5 секунд для автоматического закрытия при зависании
    this._safetyTimeout = setTimeout(() => {
      if (!this._isClosed) {
        console.warn('⚠️ AdModal: Сработал аварийный страховочный таймер 6.5с');
        this._close();
        if (typeof this.onRewardGranted === 'function') {
          this.onRewardGranted();
        }
      }
    }, 6500);
  }

  _close() {
    if (this._isClosed) return;
    this._isClosed = true;

    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
    if (this._safetyTimeout) {
      clearTimeout(this._safetyTimeout);
      this._safetyTimeout = null;
    }

    if (this.parent) {
      this.parent.removeChild(this);
    } else if (this.app && this.app.stage) {
      this.app.stage.removeChild(this);
    }
    this.destroy({ children: true });
  }
}

export default AdModal;
