import { checkProgressMissions, completeMissions } from './missions.js';
import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { CONFIG, gameContainerOffsetX } from '../config.js';
import { BALANCE } from '../config/balance.js';
import { Grid } from './Grid.js';
import { Cat } from './Cat.js';
import { SpawnSystem } from './SpawnSystem.js';
import { MergeEngine } from './MergeEngine.js';
import { DragSystem } from './DragSystem.js';
import { Economy } from './Economy.js';
import { HUD } from '../ui/HUD.js';
import { Tutorial } from '../ui/Tutorial.js';
import { NewCatModal } from '../ui/NewCatModal.js';
import { CollectionModal } from '../ui/CollectionModal.js';
import { CatDetailModal } from '../ui/CatDetailModal.js';
import { storageService } from '../services/StorageService.js';
import { syncManager } from '../services/SyncManager.js';
import { CatDeck } from '../ui/CatDeck.js';
import { AutoMergeSystem } from './AutoMergeSystem.js';
import { AutoMergeButton } from '../ui/AutoMergeButton.js';
import { FillAllButton } from '../ui/FillAllButton.js';
import { ACTION_BTN_H, ACTION_ROW_MARGIN } from '../ui/actionRowLayout.js';
import { ActionRow } from '../ui/ActionRow.js';
import { CAT_DECK_COMPACT_H, catDeckFrame } from '../ui/catDeckLayout.js';
import { whenCatTexturesChange } from '../utils/catTextures.js';
import { loadBootProgress, shouldSaveOnBoot, starterGrid } from './bootProgress.js';
import { AdModal } from '../ui/AdModal.js';
import { RubyShopModal } from '../ui/RubyShopModal.js';
import { incomeBoosterService } from './IncomeBooster.js';
import { MainMenu } from '../ui/MainMenu.js';
import { OfflineEarningsModal } from '../ui/OfflineEarningsModal.js';
import { SettingsModal } from '../ui/SettingsModal.js';
import { DailyRewardsModal } from '../ui/DailyRewardsModal.js';
import { DailyQuestsModal } from '../ui/DailyQuestsModal.js';
import { LeaderboardModal } from '../ui/LeaderboardModal.js';
import { AscensionModal } from '../ui/AscensionModal.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { eventBus } from '../utils/EventBus.js';
import { dailyRewardsService } from './DailyRewards.js';
import { dailyQuestsService } from './DailyQuests.js';
import { soundManager } from '../audio/SoundManager.js';
import { getPlatform } from '../platform/index.js';
import { UIUtils } from '../utils/UIUtils.js';
import { INVITE_FALLBACK_GEMS } from '../ui/DesktopRewardModal.js';
import { RUBY_AD_REWARD } from '../config/rubyShop.js';
import { LiveOpsRow } from '../ui/LiveOpsRow.js';
import { WorldFlightOverlay } from '../ui/WorldFlightOverlay.js';
import { StarterTributeModal } from '../ui/StarterTributeModal.js';
import { VassalsModal } from '../ui/VassalsModal.js';
import { empireMeta } from './EmpireMeta.js';
import { shouldRevealMidgameChrome, shouldOfferDailyNow, shouldSkipBootMenu } from './firstSession.js';
import { setCatWorld } from '../utils/catVisuals.js';
import { VK_GROUP_ID } from '../config/vkCommunity.js';
import { vault } from './Vault.js';
import { refreshSubscription, claimSubscriptionRubies } from './subscription.js';
import { EventsModal } from '../ui/EventsModal.js';
import { SocialModal } from '../ui/SocialModal.js';
import { MetaRow, META_ROW_H, META_ROW_BOTTOM } from '../ui/MetaRow.js';
import { openGames } from '../ui/minigames/lobby.js';
import { openOffer } from '../ui/OfferModal.js';
import { installTreasury, openTreasury } from '../ui/treasuryFx.js';
import { treasury } from './Treasury.js';
import { OFFERS } from '../config/shopCatalog.js';
import { socialApi } from '../api/social.js';
import { setBackdropWorld } from '../ui/Backdrop.js';
// TASK-042: все сохранения через storageService (VK Storage + DB + localStorage)

// Главный класс игры (3 яркие сочные кнопки + 📖 Котопедия + Главное Меню п. 4.2.10)
export class Game {
  constructor(app) {
    this.app = app;
    this.grid = null;
    this.hud = null;
    this.economy = null;
    this.spawnSystem = null;
    this.fillAllButton = null;
    this.mergeEngine = null;
    this.dragSystem = null;
    this.catDeck = null;
    this.autoMergeSystem = null;
    this.autoMergeButton = null;
    this.maxCatLevel = 1;
    this._autoSaveInterval = null;
    this._floatingInterval = null;
  }

  // Асинхронный метод инициализации игровой сцены
  async init(userName = 'Тест Игрок', profile = null) {
    this.userName = userName;
    this.vkProfile = profile && typeof profile === 'object' ? profile : {};
    // 1. Единый модуль загрузки через StorageService с каскадной конвергенцией
    // TASK-108: решения о загрузке вынесены в bootProgress.js и покрыты тестами.
    const boot = await loadBootProgress(() => storageService.loadProgress());
    const progress = boot.progress;

    // Гонка выше могла истечь, а loadProgress — завершиться уже после неё и выставить
    // lastLoadVerified = true. Тогда защита из TASK-106 снималась, хотя на экране
    // стартовая заглушка, и она уезжала в облако поверх настоящей империи.
    // Пока не увидели реальное состояние, облачные записи держим закрытыми: их
    // откроет следующая успешная загрузка (в том числе при возврате на вкладку).
    if (!boot.loaded) storageService.lastLoadVerified = false;

    this._cloudSaveOk = shouldSaveOnBoot(progress);
    this._progressLoaded = boot.loaded;

    if (progress && progress.vkId) {
      eventTracker.setUserId(progress.vkId);
    }
    if (typeof __PLATFORM__ !== 'undefined') {
      eventTracker.setPlatform(__PLATFORM__);
    }

    let startCoins           = progress.coins;
    let startGems            = progress.gems;
    let startMaxCatLevel     = progress.maxCatLevel;
    let startTotalCatsBought = progress.totalCatsBought;
    let startTotalMerges     = progress.totalMerges;
    let gridToImport         = progress.gridState;

    this.maxCatLevel = startMaxCatLevel;

    // Купленное навсегда нужно до первого расчёта дохода. Облако молчит дольше
    // трёх секунд — играем с локальной копией и применяем, когда ответит.
    const vaultLoad = vault.pull().catch(() => false);
    // Подписка спрашивается рядом и старт не держит. Рубины — после сейфа: в нём день прошлой выдачи.
    this._subscriptionReady = Promise.all([vaultLoad, refreshSubscription().catch(() => null)])
      .then(() => this._applySubscription());
    await Promise.race([vaultLoad, new Promise((resolve) => setTimeout(resolve, 3000))]);
    // Опоздавший ответ облака только обновляет экран: сохранять во время загрузки нельзя.
    vaultLoad.then(() => {
      if (!this.economy) return;
      this._applyIncomeBuffs();
      if (this.autoMergeButton) this.autoMergeButton.updateLabel();
      if (this.metaRow) this.metaRow.refresh();
    });

    // 1. Единый центральный контейнер игры для 100% идеального центрирования на всех экранах (ПК VK, мобы, планшеты)
    this.gameContainer = new Container();
    this.gameContainer.sortableChildren = true;
    this.app.stage.addChild(this.gameContainer);

    const updateCentering = () => {
      const screenW = this.app.screen && Number.isFinite(this.app.screen.width)
        ? this.app.screen.width
        : CONFIG.GAME_WIDTH;
      this.gameContainer.x = gameContainerOffsetX(screenW, CONFIG.GAME_WIDTH);
    };
    updateCentering();
    try {
      if (this.app.renderer && typeof this.app.renderer.on === 'function') {
        this.app.renderer.on('resize', updateCentering);
      }
    } catch (e) {
      console.warn('Pixi resize hook skipped:', e);
    }

    // 2. Создание HUD интерфейса с кнопкой 📖 Котопедии
    const openCollection = () => this.openCollection();

    const openMenu = () => {
      this.showMainMenu();
    };

    this.hud = new HUD(this.app, openCollection, openMenu, {
      onOpenShop: () => this.showRubyShop('hud'),
      onWatchRubyAd: () => this.showRubyAd()
    });
    this.hud.position.set(0, 0);
    this.hud.zIndex = 100;
    this.hud.update(startCoins, startGems, 0);
    this.gameContainer.addChild(this.hud);

    // 3. Увеличенное сочное игровое поле 5x5 (всцентрировано ровно по CONFIG.GAME_WIDTH)
    this.grid = new Grid(this.app);
    const gridWidth = 5 * (CONFIG.CELL_SIZE + CONFIG.GRID_PADDING) + CONFIG.GRID_PADDING;
    this.grid.x = Math.max(0, Math.floor((CONFIG.GAME_WIDTH - gridWidth) / 2));
    this.grid.y = 58;
    this.grid.zIndex = 50;
    this.gameContainer.addChild(this.grid);

    // 4. Восстановление состояния котиков на сетке через StorageService
    if (gridToImport && Array.isArray(gridToImport) && gridToImport.length > 0) {
      this.grid.importState(gridToImport);
    } else {
      // TASK-117: заряженное поле новичка живёт в одном месте — bootProgress.
      this.grid.importState(starterGrid());
    }

    // Вычисляем максимальный уровень на сетке при старте
    this.grid.slots.forEach((cat) => {
      if (cat && cat.level > this.maxCatLevel) {
        this.maxCatLevel = cat.level;
      }
    });

    // 5. Экономика
    this.economy = new Economy(this.grid);
    this.economy.getMaxLevel = () => this.maxCatLevel;
    this.economy.mintPercent = empireMeta.mint;
    installTreasury(this);
    this.grid.raiseTo(this.economy.getSpawnLevel());
    this.economy.onUpdate = (coins, gems, ips) => {
      if (this.economy.incomeMultiplier !== this._wantedMultiplier() || this.economy.mintPercent !== empireMeta.mint) {
        this._applyIncomeBuffs();
      }
      if (this.hud) this.hud.update(coins, gems, ips);
      if (this.spawnSystem) this.spawnSystem.updateButtonLabel();
      if (this.fillAllButton) this.fillAllButton.updateLabel();
      if (this.autoMergeButton) this.autoMergeButton.updateLabel();
    };
    this.economy.setBalance(startCoins, startGems, startTotalCatsBought, startTotalMerges);
    setCatWorld(empireMeta.worldIndex);
    setBackdropWorld(empireMeta.worldIndex);
    this._applyIncomeBuffs();
    this.economy.startTicker();

    if (this._cloudSaveOk) this._saveToLocalStorage();

    // 6. Ряд из 3-х кнопок управления:
    const buttonRowY = this.grid.y + gridWidth + 12;
    this._buttonRowY = buttonRowY;

    // A) 🐱 Купить — клик + Hold-to-buy
    this.spawnSystem = new SpawnSystem(this.app, this.grid, this.economy, (cost) => {
      if (this.fillAllButton) this.fillAllButton.updateLabel();
      if (this.autoMergeButton) this.autoMergeButton.updateLabel();
      if (this.economy) {
        eventTracker.trackCatBought(cost, this.economy.totalCatsBought, this.economy.coins);
      }
      eventBus.emit('CAT_SPAWNED', { cost });
      dailyQuestsService.progress('buy', 1);
      this._saveToLocalStorage();
    });
    this.spawnSystem.updateButtonLabel();

    // B) 📦 Заполнить — выкуп свободных слотов за монеты
    this.fillAllButton = new FillAllButton(this.app, this.grid, this.economy, async () => {
      const freeSlots = [];
      for (let i = 0; i < 25; i++) {
        if (this.grid.slots[i] === null) {
          freeSlots.push(i);
        }
      }

      if (freeSlots.length === 0) {
        if (this.fillAllButton) this.fillAllButton._showWarning('Поле полно!');
        return;
      }

      const quote = this.economy.quoteFill(freeSlots.length);
      const spawnLevel = this.economy.getSpawnLevel();
      const spawnCount = quote.count;
      const actualTotalCost = quote.cost;

      if (spawnCount === 0 || actualTotalCost <= 0) {
        if (this.fillAllButton) this.fillAllButton._showWarning(this.economy.waitText(this.economy.getCatCost()));
        eventTracker.trackActionBlocked('no_coins', {
          context: 'fill_all',
          free_slots: freeSlots.length,
          balance: this.economy ? Number(this.economy.coins) || 0 : 0
        });
        return;
      }

      if (this.economy) {
        this.economy.spend(actualTotalCost, 0, { fill: true });
        this.economy.totalCatsBought += spawnCount;
        this.economy.totalCatsCreated += spawnCount;
      }

      for (let i = 0; i < spawnCount; i++) {
        const slot = freeSlots[i];
        const cat = new Cat(spawnLevel, slot);
        this.grid.addCat(cat, slot);

        if (this.dragSystem && typeof this.dragSystem.makeDraggable === 'function') {
          this.dragSystem.makeDraggable(cat);
        }

        if (this.spawnSystem) {
          this.spawnSystem._animateBounce(cat);
        }
      }

      eventTracker.trackFillAllTriggered(spawnCount, actualTotalCost, freeSlots.length);
      eventBus.emit('CAT_SPAWNED', { count: spawnCount, fill: true });
      dailyQuestsService.progress('buy', spawnCount);

      if (this.economy) {
        this.economy.recalcAfterMerge();
      }
      if (this.spawnSystem) this.spawnSystem.updateButtonLabel();
      if (this.fillAllButton) this.fillAllButton.updateLabel();
      if (this.autoMergeButton) this.autoMergeButton.updateLabel();
      if (this.hud && this.economy) this.hud.update(this.economy.coins, this.economy.gems, this.economy.incomePerSecond);

      this._saveToLocalStorage();
      storageService.saveProgress(this._getStateSnapshot()).catch((e) => {
        console.error('Ошибка фонового сохранения после массовой покупки:', e);
      });
    });

    // C) ⚡ Соединить все
    this.autoMergeButton = new AutoMergeButton(this.app, this.economy, async () => {
      let count = 0;
      if (this.autoMergeSystem) {
        count = await this.autoMergeSystem.runAutoMerge();
      }
      // Без пар ничего не соединилось: ни задание, ни аналитика это не считают.
      if (count > 0) {
        eventTracker.trackAutoMergeTriggered(vault.has('auto') ? 0 : 5, count);
        dailyQuestsService.progress('auto_merge', 1);
      }
      if (this.fillAllButton) this.fillAllButton.updateLabel();
      this._saveToLocalStorage();
      return count;
    }, () => {
      this.showRubyShop('auto_merge_no_rubies');
    }, () => this.showRescueOffer(), this.grid);

    this.actionRow = new ActionRow({
      buy: this.spawnSystem,
      fill: this.fillAllButton,
      merge: this.autoMergeButton
    });
    this.actionRow.y = buttonRowY;
    this.actionRow.zIndex = 90;
    this.gameContainer.addChild(this.actionRow);

    this.liveOpsRow = new LiveOpsRow(this.app, this.economy, {
      onBuffs: () => this._applyIncomeBuffs(),
      onPortal: () => this.flyToNextWorld(),
      onLayout: () => this._layoutChrome()
    });
    this.liveOpsRow.x = ACTION_ROW_MARGIN;
    this.liveOpsRow.zIndex = 10;
    this.gameContainer.addChild(this.liveOpsRow);

    this.metaRow = new MetaRow({
      shop: () => this.showRubyShop('meta_row'),
      pass: () => this.showEvents('pass'),
      wheel: () => this.showEvents('wheel'),
      treasury: () => openTreasury(this),
      social: () => this.showSocial('cup'),
      games: () => openGames(this)
    });
    this.metaRow.zIndex = 95;
    this.gameContainer.addChild(this.metaRow);

    // 7. Панель «📖 Котопедия» прямо на главном экране под кнопками управления
    this.catDeck = new CatDeck(this.app, this.maxCatLevel, (level, isUnlocked) => {
      if (isUnlocked) {
        const detailModal = new CatDetailModal(this.app, level);
        detailModal.zIndex = 99999;
        this.app.stage.addChild(detailModal);
      }
    });
    this.catDeck.updateMaxLevel(this.maxCatLevel);
    this.catDeck.zIndex = 70;
    this.gameContainer.addChild(this.catDeck);
    this._dailyOfferedThisBoot = false;
    this._bootHooksRan = false;
    this._applyFirstSessionChrome();
    whenCatTexturesChange(() => {
      if (this.grid && typeof this.grid.refreshCatArt === 'function') this.grid.refreshCatArt();
      if (this.catDeck && typeof this.catDeck._draw === 'function') this.catDeck._draw();
    });
    if (this.grid && typeof this.grid.refreshCatArt === 'function') this.grid.refreshCatArt();

    // 8. Движок Merge и Drag
    const onMerge = (newLevel, slotIndex) => {
      console.log(`✨ Merge! Новый котик уровня ${newLevel} в слоте ${slotIndex}`);
      if (this.economy) {
        this.economy.totalMerges++;
      }
      const combo = (this.dragSystem && this.dragSystem._comboCount) || 1;
      eventBus.emit('CATS_MERGED', { level: newLevel, combo });
      dailyQuestsService.progress('merge', 1);
      this._countMergeForMeta();
      eventTracker.trackManualMerge(newLevel - 1, newLevel);
      // Один раз за установку: время до первого самостоятельного слияния
      try {
        eventTracker.trackFirstMerge(
          localStorage.getItem('cat_empire_tutorial_outcome') === 'skip'
        );
      } catch (e) {}
      this._saveToLocalStorage();
      checkProgressMissions({ maxLevel: Math.max(newLevel, this.maxCatLevel), merges: this.economy?.totalMerges });

      if (newLevel > this.maxCatLevel) {
        const oldSpawn = this.economy ? this.economy.getSpawnLevel() : 1;
        this.maxCatLevel = newLevel;
        const spawnLevel = this.economy ? this.economy.getSpawnLevel() : 1;
        this.grid.raiseTo(spawnLevel);
        empireMeta.noteBest(empireMeta.worldIndex, this.maxCatLevel);
        eventTracker.trackMaxCatLevelReached(newLevel);
        eventBus.emit('NEW_CAT_UNLOCKED', { level: newLevel });
        if (this.spawnSystem) this.spawnSystem._stopHold();
        if (this.catDeck) this.catDeck.updateMaxLevel(this.maxCatLevel);

        const isGodCat = newLevel >= 15;
        const alreadyAscended = empireMeta.wasGodClaimed(empireMeta.worldIndex);
        const rewardGems = isGodCat && !alreadyAscended ? 50 : 5;
        if (this.economy) this.economy.addGems(rewardGems);

        if (isGodCat && !alreadyAscended) {
          empireMeta.markGodClaimed(empireMeta.worldIndex);
          const ascension = new AscensionModal(this.app, {
            onFly: () => this.flyToNextWorld(),
            onStay: () => {
              empireMeta.setPendingFlight(true);
              if (this.liveOpsRow) this.liveOpsRow._tick();
              this._syncToCloud();
            }
          });
          this.app.stage.addChild(ascension);
        } else {
          // «Соединить» открывает несколько уровней разом: одно окно с общей наградой, а не стопка до черноты.
          let shownGems = rewardGems;
          this.app.stage.children.filter((c) => c instanceof NewCatModal).forEach((old) => {
            shownGems += old.rewardGems;
            old.destroy({ children: true });
          });
          const newCatModal = new NewCatModal(this.app, newLevel, shownGems, async () => {
            this._syncToCloud();
            this._afterCatsUnderstood();
            if (spawnLevel > oldSpawn) UIUtils.showToast(this.app.stage, `Теперь приходят коты ${spawnLevel} уровня!`);
          });
          newCatModal.zIndex = 99999;
          this.app.stage.addChild(newCatModal);
        }
      }
    };

    this.mergeEngine = new MergeEngine(this.grid, onMerge);

    const onStateChange = async () => {
      this.economy.recalcAfterMerge();
      if (this.spawnSystem) this.spawnSystem.updateButtonLabel();
      if (this.fillAllButton) this.fillAllButton.updateLabel();
      if (this.autoMergeButton) this.autoMergeButton.updateLabel();
      this._syncToCloud();
    };

    this.dragSystem = new DragSystem(this.app, this.grid, this.mergeEngine, onStateChange);
    this.spawnSystem.dragSystem = this.dragSystem;

    // Подключаем DragSystem к AutoMergeSystem
    this.autoMergeSystem = new AutoMergeSystem(
      this.app,
      this.grid,
      this.mergeEngine,
      this.dragSystem,
      async (mergesCount) => {
        console.log(`⚡ Авто-Merge выполнил ${mergesCount} слияний!`);
        this.economy.recalcAfterMerge();
        if (this.spawnSystem) this.spawnSystem.updateButtonLabel();
        if (this.fillAllButton) this.fillAllButton.updateLabel();
        if (this.autoMergeButton) this.autoMergeButton.updateLabel();
        this._syncToCloud();
      }
    );

    // Сделать все существующие котики на сетке перетаскиваемыми
    this.grid.slots.forEach((cat) => {
      if (cat !== null) this.dragSystem.makeDraggable(cat);
    });

    this._startFloatingIncomePopups();
    this._bindLifecycleFlushes();

    const showTutorialIfNeeded = (force = false) => {
      let tutorialDone = null;
      try {
        tutorialDone = localStorage.getItem('cat_empire_tutorial_done');
      } catch (e) {}
      if (!force && (tutorialDone || this.maxCatLevel > 1 || (this.economy && this.economy.totalCatsBought > 0))) {
        try { localStorage.setItem('cat_empire_tutorial_done', '1'); } catch (e) {}
        return;
      }
      const tutorial = new Tutorial(this.app, () => {
        console.log('✅ Туториал завершён!');
      });
      tutorial.zIndex = 99990;
      this.gameContainer.addChild(tutorial);
    };

    window.resetTutorial = () => {
      try { localStorage.removeItem('cat_empire_tutorial_done'); } catch (e) {}
      showTutorialIfNeeded(true);
      console.log('🔄 Туториал перезапущен!');
    };

    let lastTimestamp = 0;
    try {
      lastTimestamp = parseInt(localStorage.getItem('cat_empire_last_timestamp') || '0', 10);
    } catch (e) {}
    const now = Date.now();
    let offlineSeconds = 0;
    if (lastTimestamp > 0 && now > lastTimestamp) {
      // «Ночная стража»: сутки вместо восьми часов и полный доход вместо половины.
      const cap = vault.has('offline') ? 86400 : 28800;
      offlineSeconds = Math.min(cap, Math.floor((now - lastTimestamp) / 1000));
    }
    try { localStorage.setItem('cat_empire_last_timestamp', String(now)); } catch (e) {}

    const ips = this.economy ? this.economy.incomePerSecond : 0;
    const baseOfflineCoins = Math.round(offlineSeconds * ips * (vault.has('offline') ? 1 : 0.5));
    const offlineMinutes = Math.floor(offlineSeconds / 60);

    this._runBootHooks = () => {
      if (this._bootHooksRan) return;
      this._bootHooksRan = true;
      if (this.hud) this.hud.showMenuOverlay();
      this._subscriptionReady.then(() => this._grantSubscriptionRubies());
      checkProgressMissions({ maxLevel: this.maxCatLevel, merges: this.economy?.totalMerges });

      const chromeRevealed = shouldRevealMidgameChrome({
        maxCatLevel: this.maxCatLevel,
        totalMerges: this.economy ? this.economy.totalMerges : 0
      });

      const afterHooks = () => {
        const isBeginner = (this.maxCatLevel <= 1 && (this.economy ? this.economy.totalMerges : 0) <= 10);
        if (!isBeginner && offlineSeconds >= 60 && baseOfflineCoins >= 10) {
          const modal = new OfflineEarningsModal(
            this.app,
            this.economy,
            baseOfflineCoins,
            offlineMinutes,
            () => {
              console.log(`⏰ Офлайн-доход за ${offlineMinutes} мин забран!`);
              this._syncToCloud();
              showTutorialIfNeeded();
            }
          );
          modal.zIndex = 99999;
          this.app.stage.addChild(modal);
        } else {
          showTutorialIfNeeded();
        }
      };

      if (shouldOfferDailyNow({
        chromeRevealed,
        canClaim: dailyRewardsService.getState().canClaim,
        alreadyOffered: this._dailyOfferedThisBoot
      })) {
        this._dailyOfferedThisBoot = true;
        this.showDailyRewards(afterHooks);
      } else {
        afterHooks();
      }
    };

    this._onMenuPlayCallback = () => this._runBootHooks();
    try {
      if (shouldSkipBootMenu()) this._runBootHooks();
      else this.showMainMenu();
    } catch (e) {
      console.warn('Boot menu/tutorial skipped:', e);
    }

    this._saveToLocalStorage();

    // 10. Авто-сохранение каждые 30 секунд через storageService (VK Storage + DB + localStorage)
    if (this._autoSaveInterval) clearInterval(this._autoSaveInterval);
    this._autoSaveInterval = setInterval(async () => {
      try {
        await this._syncToCloud();
        this._submitScore();
        console.log('🔄 Авто-сохранение (VK Storage + DB + localStorage) выполнено');
      } catch (e) {
        console.error('Ошибка авто-сохранения:', e);
      }
    }, 30000);
  }

  _wantedMultiplier() {
    const timed = incomeBoosterService.isActive() || empireMeta.isEdictActive() ? 2 : 1;
    return timed * (vault.has('x2') ? 2 : 1);
  }

  /** Слияние двигает пропуск, копилку и турнир. */
  _countMergeForMeta() {
    const wasFull = vault.piggyFull;
    vault.addXp(1);
    vault.feedPiggy(1);
    vault.addWeekScore(1);
    if (!wasFull && vault.piggyFull) {
      UIUtils.showToast(this.app.stage, 'Копилка полна! Загляни в лавку');
    }
  }

  async _submitScore() {
    const week = vault.weekScore();
    const key = `${week.id}:${week.score}`;
    if (!week.score || key === this._sentScore) return;
    const res = await socialApi.score(week.id, week.score);
    if (res && res.ok) this._sentScore = key;
  }

  // TASK-042: Единая точка сохранения во все хранилища
  _getStateSnapshot() {
    const resetting = typeof localStorage !== 'undefined'
      && localStorage.getItem('cat_empire_is_reset') === '1';
    return {
      coins: this.economy.coins,
      gems: this.economy.gems,
      totalCatsBought: this.economy.totalCatsBought,
      totalMerges: this.economy.totalMerges,
      maxCatLevel: this.maxCatLevel,
      gridState: this.grid ? this.grid.exportState() : [],
      isReset: resetting
    };
  }

  // TASK-042a: Дебаунсированное сохранение через storageService (VK Storage + DB + localStorage)
  //
  // TASK-105: раньше здесь стояла та же проверка isStarterSnapshot, что и в разовом
  // сохранении сразу после загрузки (ниже) — но _cloudSaveOk выставляется в true ТОЛЬКО
  // если этот же guard её пропустил. Пока игрок в стартовом диапазоне (<=2 купленных
  // кота, 0 слияний), guard блокирует сохранение, а значит _cloudSaveOk никогда не
  // станет true — заперто само на себя. Купил кота, перезагрузил страницу — прогресс
  // терялся всегда, без сети, без Railway, на любом устройстве. Здесь снимаем guard:
  // это уже РЕАЛЬНОЕ действие игрока, а не разовая загрузочная заглушка ниже. Пустой
  // снимок не перезатрёт лучший облачный прогресс — это уже защищено рангом в
  // storageService.mergeStates().
  _syncToCloud() {
    if (!this.economy) return;
    const snap = this._getStateSnapshot();
    this._cloudSaveOk = true;
    syncManager.scheduleSave(snap, 800);
  }

  // Обратная совместимость: старый метод
  _saveToLocalStorage() {
    this._syncToCloud();
  }

  // TASK-042b + защита от потери данных при сворачивании
  _bindLifecycleFlushes() {
    const handleVisibility = async () => {
      if (!this.economy) return;

      if (document.hidden) {
        // TASK-105: тот же самозапирающийся guard, что был в _syncToCloud — снят по той же причине
        await syncManager.flushImmediate(this._getStateSnapshot());
      } else {
        // Возврат на вкладку — подтянуть свежие данные из облака
        try {
          const cloudState = await storageService.loadProgress();
          if (cloudState && this.economy) {
            // Принять облачные данные, если они свежее
            const cloudMerges = Number(cloudState.totalMerges) || 0;
            const cloudBought = Number(cloudState.totalCatsBought) || 0;
            const cloudMaxLevel = Number(cloudState.maxCatLevel) || 1;
            const localMerges = this.economy.totalMerges || 0;
            const localBought = this.economy.totalCatsBought || 0;
            const localMaxLevel = this.maxCatLevel || 1;

            const isResetting = typeof localStorage !== 'undefined'
              && localStorage.getItem('cat_empire_is_reset') === '1';
            if (isResetting) return;

            const isCloudFresher = cloudMerges > localMerges ||
              (cloudMerges === localMerges && cloudBought > localBought) ||
              cloudMaxLevel > localMaxLevel;

            if (isCloudFresher) {
              this.economy.setBalance(
                cloudState.coins,
                cloudState.gems,
                cloudState.totalCatsBought,
                cloudState.totalMerges
              );
              this.maxCatLevel = cloudState.maxCatLevel || this.maxCatLevel;
              // Не перезаписываем активное игровое поле локальной сессии если игрок в процессе взаимодействия
              const isGridEmpty = this.grid ? this.grid.getActiveCatsCount() === 0 : true;
              if (cloudState.gridState && this.grid && isGridEmpty) {
                this.grid.importState(cloudState.gridState);
                this.grid.slots.forEach((cat) => {
                  if (cat !== null && this.dragSystem) this.dragSystem.makeDraggable(cat);
                });
              }
              if (this.grid && this.grid.raiseTo(this.economy.getSpawnLevel())) this.economy.recalcAfterMerge();
              if (this.catDeck) this.catDeck.updateMaxLevel(this.maxCatLevel);
              if (this.hud) this.hud.update(this.economy.coins, this.economy.gems, this.economy.incomePerSecond);
              console.log('☁️ Прогресс синхронизирован из облака!');
            }
          }
        } catch (e) {
          console.warn('Ошибка синхронизации при возврате:', e);
        }
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    // Уходя, сообщаем серверу свежие поводы: копилка могла наполниться за эту игру.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && getPlatform().id === 'vk' && vault.data.notify === 'on') {
        socialApi.reminders(true, this._reminderReasons());
      }
    });
    window.addEventListener('pagehide', () => {
      if (!this.economy) return;
      syncManager.flushImmediate(this._getStateSnapshot());
    });
  }

  _startFloatingIncomePopups() {
    if (this._floatingInterval) clearInterval(this._floatingInterval);

    // По одной подписи на ячейку на всю игру: новая картинка текста для каждого кота
    // раз в секунду подвешивала кадр, особенно во время слияний.
    const style = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: 13,
      fontWeight: 'bold',
      fill: '#ffe27a'
    });
    const popups = [];
    const duration = 750;
    let start = 0;
    let frame = 0;

    const anim = () => {
      const p = (performance.now() - start) / duration;
      for (const popup of popups) {
        if (!popup || popup.destroyed || !popup.visible) continue;
        if (p < 1) {
          popup.y = popup.baseY - p * 14;
          popup.alpha = p < 0.6 ? 1 : (1 - p) / 0.4;
        } else {
          popup.visible = false;
        }
      }
      if (p < 1) frame = requestAnimationFrame(anim);
    };

    this._floatingInterval = setInterval(() => {
      // В фоновой вкладке кадры стоят, а таймер идёт.
      if (!this.grid || !this.grid.slots || document.hidden) return;

      this.grid.slots.forEach((cat, slotIndex) => {
        let popup = popups[slotIndex];
        if (!cat || !cat.level) {
          if (popup && !popup.destroyed) popup.visible = false;
          return;
        }
        const pos = this.grid.getSlotPosition(slotIndex);
        if (!popup || popup.destroyed) {
          popup = new Container();
          popup.eventMode = 'none';
          popup.plate = new Graphics();
          popup.caption = new Text({ text: '', style });
          popup.caption.anchor.set(0.5, 0.5);
          popup.addChild(popup.plate, popup.caption);
          popups[slotIndex] = popup;
        }
        const label = `+${UIUtils.formatNumber(Math.pow(2, cat.level - 1))}`;
        if (popup.caption.text !== label) {
          popup.caption.text = label;
          const w = Math.ceil(popup.caption.width) + 10;
          popup.plate.clear().roundRect(-w / 2, -9, w, 18, 9)
            .fill({ color: 0x1f0f45, alpha: 0.92 })
            .stroke({ color: 0xf0b843, width: 1.5 });
        }
        // Внизу своей ячейки, слева от медальона уровня: выше — это уже подушка соседнего ряда.
        popup.baseY = pos.y + CONFIG.CELL_SIZE - 12;
        popup.position.set(pos.x + 27, popup.baseY);
        popup.alpha = 1;
        popup.visible = true;
        // Поверх только что появившихся котов.
        this.grid.addChild(popup);
      });

      start = performance.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(anim);
    }, 1250);
  }

  // TASK-044: Главное стартовое меню (Соответствие правилу 4.2.10 VK Mini Apps)
  showMainMenu() {
    if (this.hud) this.hud.hideMenuOverlay();

    if (this._mainMenuInstance) {
      if (this._mainMenuInstance.parent) {
        this._mainMenuInstance.parent.removeChild(this._mainMenuInstance);
      }
      this._mainMenuInstance.destroy();
      this._mainMenuInstance = null;
    }

    this._mainMenuInstance = new MainMenu(this.app, {
      onPlay: () => {
        if (this._mainMenuInstance) {
          if (this._mainMenuInstance.parent) {
            this._mainMenuInstance.parent.removeChild(this._mainMenuInstance);
          }
          this._mainMenuInstance.destroy();
          this._mainMenuInstance = null;
        }
        if (this.hud) this.hud.showMenuOverlay();
        console.log('▶️ Игра запущена из главного меню!');
        soundManager.unlock();
        if (this._onMenuPlayCallback) {
          const cb = this._onMenuPlayCallback;
          this._onMenuPlayCallback = null;
          cb();
        }
      },
      onOpenCollection: () => this.openCollection(),
      onOpenSettings: () => {
        this.showSettingsModal();
      },
      onOpenDaily: () => this.showDailyRewards(),
      onOpenQuests: () => this.showDailyQuests(),
      onOpenLeaderboard: () => this.showLeaderboard(),
      onInvite: () => this.inviteFriends(),
      onOpenShop: () => this.showRubyShop('menu'),
      onOpenCourt: () => this.joinCourt(),
      dailyAvailable: dailyRewardsService.getState().canClaim,
      questsClaimable: dailyQuestsService.getState().claimable
    });

    this._mainMenuInstance.zIndex = 999990;
    this.gameContainer.addChild(this._mainMenuInstance);
  }

  showSettingsModal() {
    const modal = new SettingsModal(this.app, () => {});
    modal.zIndex = 999999;
    this.gameContainer.addChild(modal);
  }

  showDailyRewards(onDone) {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (typeof onDone === 'function') onDone();
    };
    const modal = new DailyRewardsModal(this.app, this.economy, (reward) => {
      if (reward && reward.catLevel) {
        this._spawnRewardCat(reward.catLevel);
      }
      if (reward?.streak >= 7) completeMissions('streak7');
      this._saveToLocalStorage();
    }, () => {
      finish();
      this._remindersHeartbeat();
    });
    this.app.stage.addChild(modal);
  }

  showDailyQuests() {
    const modal = new DailyQuestsModal(this.app, this.economy, () => this._saveToLocalStorage());
    this.app.stage.addChild(modal);
  }

  showLeaderboard() {
    let vkId = this.vkProfile && this.vkProfile.id ? String(this.vkProfile.id) : '';
    try {
      vkId = vkId || String(localStorage.getItem('cat_empire_vk_user_id') || '');
    } catch (e) {}
    const modal = new LeaderboardModal(this.app, {
      maxCatLevel: this.maxCatLevel,
      coins: this.economy ? this.economy.coins : 0,
      vkId,
      firstName: (this.vkProfile && this.vkProfile.firstName) || '',
      lastName: (this.vkProfile && this.vkProfile.lastName) || ''
    });
    this.app.stage.addChild(modal);
  }

  _layoutChrome() {
    const y = this._buttonRowY;
    if (y == null) return;
    if (this.actionRow) this.actionRow.y = y;
    const opsY = y + ACTION_BTN_H + 8;
    if (this.liveOpsRow) {
      this.liveOpsRow.x = ACTION_ROW_MARGIN;
      this.liveOpsRow.y = opsY;
    }
    const opsH = this.liveOpsRow && this.liveOpsRow.visibleHeight ? this.liveOpsRow.visibleHeight : 0;
    const navY = CONFIG.GAME_HEIGHT - META_ROW_H - META_ROW_BOTTOM;
    if (this.metaRow) this.metaRow.y = navY;
    if (this.catDeck) {
      const frame = catDeckFrame({
        buttonRowY: y,
        actionBtnH: ACTION_BTN_H,
        liveOpsH: opsH,
        gameHeight: navY,
        minDeckH: CAT_DECK_COMPACT_H
      });
      // Совсем нет места (например, открыт ряд событий) — колода есть в Котопедии из шапки.
      this.catDeck.visible = navY - frame.y >= CAT_DECK_COMPACT_H;
      this.catDeck.y = frame.y;
      if (typeof this.catDeck.setDeckHeight === 'function') {
        this.catDeck.setDeckHeight(frame.h);
      }
    }
  }

  _applyFirstSessionChrome() {
    [this.fillAllButton, this.autoMergeButton].forEach((btn) => {
      if (!btn) return;
      btn.visible = true;
    });
    if (this.actionRow && typeof this.actionRow.armButtons === 'function') {
      this.actionRow.armButtons();
    }
    this._layoutChrome();
  }

  _afterCatsUnderstood() {
    this._applyFirstSessionChrome();
    if (!shouldOfferDailyNow({
      chromeRevealed: true,
      canClaim: dailyRewardsService.getState().canClaim,
      alreadyOffered: this._dailyOfferedThisBoot
    })) {
      return;
    }
    this._dailyOfferedThisBoot = true;
    this.showDailyRewards();
  }

  showRubyShop(source = 'unknown', tab) {
    const modal = new RubyShopModal(
      this.app, this.economy, () => this._refreshAfterPurchase(), source, this, tab
    );
    modal.zIndex = 9999999;
    this.app.stage.addChild(modal);
  }

  /** Подписка включилась: «Соединить» даром, баннер убираем. */
  _applySubscription() {
    if (this.autoMergeButton) this.autoMergeButton.updateLabel();
    if (vault.subActive()) getPlatform().hideBannerAd().catch(() => {});
  }

  _grantSubscriptionRubies() {
    // Пока настоящий прогресс не прочитан, рубины легли бы в заглушку и пропали.
    if (!this.economy || !this._progressLoaded) return;
    const rubies = claimSubscriptionRubies(this.economy);
    if (rubies) UIUtils.showToast(this.app.stage, `Царская подписка: +${UIUtils.formatRubies(rubies)}`);
  }

  _refreshAfterPurchase() {
    if (!this.economy) return;
    this._applySubscription();
    this._applyIncomeBuffs();
    this._saveToLocalStorage();
    if (this.metaRow) this.metaRow.refresh();
    if (this.liveOpsRow) this.liveOpsRow._tick();
    this._layoutChrome();
  }

  showEvents(tab = 'pass') {
    const modal = new EventsModal(this.app, this, tab, () => this._refreshAfterPurchase());
    this.app.stage.addChild(modal);
  }

  showSocial(tab = 'cup') {
    const modal = new SocialModal(this.app, this, tab, () => this._refreshAfterPurchase());
    this.app.stage.addChild(modal);
  }

  /** Не хватило рубинов: раз в день выгодный набор, дальше обычный выбор. */
  showRescueOffer() {
    if (!vault.rescueAvailable()) return false;
    vault.markRescueShown();
    openOffer(this.app, this.economy, OFFERS.rescue, {
      reason: 'Не хватает рубинов на слияние',
      onGranted: () => this._refreshAfterPurchase(),
      onMore: () => this.showRubyShop('auto_merge_no_rubies')
    });
    return true;
  }

  showStarterTribute() {
    const modal = new StarterTributeModal(this.app, this.economy, () => this._applyIncomeBuffs(), () => this._saveToLocalStorage());
    modal.zIndex = 9999999;
    this.app.stage.addChild(modal);
  }

  openCollection() {
    empireMeta.noteBest(empireMeta.worldIndex, this.maxCatLevel);
    const modal = new CollectionModal(this.app, this.maxCatLevel, () => {
      setCatWorld(empireMeta.worldIndex);
    }, {
      worldIndex: empireMeta.worldIndex,
      bestByWorld: empireMeta.snapshot().bestByWorld,
      worldsCleared: empireMeta.worldsCleared
    });
    modal.zIndex = 999999;
    this.app.stage.addChild(modal);
  }

  _applyIncomeBuffs() {
    if (!this.economy) return;
    this.economy.bonusPercent = treasury.incomeBonus();
    this.economy.setBuffs(empireMeta.mint, this._wantedMultiplier());
    if (this.hud) this.hud.update(this.economy.coins, this.economy.gems, this.economy.incomePerSecond);
  }

  flyToNextWorld() {
    const firstFlight = empireMeta.worldsCleared === 0;
    empireMeta.noteBest(empireMeta.worldIndex, this.maxCatLevel);
    const nextIndex = empireMeta.worldIndex + 1;
    const overlay = new WorldFlightOverlay(this.app, nextIndex, () => {
      empireMeta.flyToNextWorld(this.maxCatLevel);
      setCatWorld(empireMeta.worldIndex);
      setBackdropWorld(empireMeta.worldIndex);
      const spawnLevel = BALANCE.getSpawnCatLevel(1, empireMeta.mint);
      const hoard = this.economy ? this.economy.coins / Math.max(1, this.economy.incomePerSecond) : 0;
      if (this.grid) {
        this.grid.importState([
          { slotIndex: 0, catLevel: spawnLevel },
          { slotIndex: 1, catLevel: spawnLevel }
        ]);
        if (this.dragSystem) {
          this.grid.slots.forEach((cat) => {
            if (cat) this.dragSystem.makeDraggable(cat);
          });
        }
      }
      this.maxCatLevel = spawnLevel;
      if (this.economy) {
        this.economy.setBalance(0, this.economy.gems, 0, this.economy.totalMerges);
        this._applyIncomeBuffs();
        // Запас переезжает по ценам новой земли: столько же минут дохода, сколько накопил.
        this.economy.coins = Math.max(BALANCE.INITIAL_COINS, Math.round(hoard * this.economy.incomePerSecond));
        this.economy.recalcAfterMerge();
      }
      this._applyFirstSessionChrome();
      if (this.catDeck) this.catDeck.updateMaxLevel(this.maxCatLevel);
      if (this.liveOpsRow) this.liveOpsRow._tick();
      if (this.spawnSystem) this.spawnSystem.updateButtonLabel();
      if (this.fillAllButton) this.fillAllButton.updateLabel();
      this._saveToLocalStorage();
      UIUtils.showToast(this.app.stage, 'Новая территория. Новые котики.');
      if (firstFlight && !empireMeta.snapshot().vassalsSummoned) {
        const vassals = new VassalsModal(this.app, this.economy, () => {
          const vk = getPlatform();
          return vk.invite();
        }, () => this._saveToLocalStorage());
        this.app.stage.addChild(vassals);
      }
    });
    this.app.stage.addChild(overlay);
  }

  async enableReminders() {
    const res = await getPlatform().allowNotifications();
    vault.setNotify(res.success ? 'on' : 'asked');
    if (res.success) await socialApi.reminders(true, this._reminderReasons());
    return res.success;
  }

  _reminderReasons() {
    return { piggyFull: vault.piggyFull, offlineHours: vault.has('offline') ? 24 : 8 };
  }

  /** Разрешившим — отметка «игрок заходил»; остальных один раз спрашиваем со второго дня. */
  _remindersHeartbeat() {
    const back = vault.returning();
    if (getPlatform().id !== 'vk') return;
    if (vault.data.notify === 'on') socialApi.reminders(true, this._reminderReasons());
    else if (back && !vault.data.notify) this.enableReminders();
  }

  async joinCourt() {
    const vk = getPlatform();
    if (empireMeta.snapshot().communityJoined) {
      UIUtils.showToast(this.app.stage, 'Ты уже в паблике');
      return;
    }
    const result = await vk.joinCommunity(VK_GROUP_ID);
    if (result && result.noGroup) {
      UIUtils.showToast(this.app.stage, 'Паблик скоро откроется');
      return;
    }
    if (result && result.success && !result.simulated) {
      this.economy.addGems(5);
      empireMeta.markCommunityJoined();
      eventTracker.track('community_joined', { group_id: VK_GROUP_ID });
      this._saveToLocalStorage();
      UIUtils.showToast(this.app.stage, `Ты в паблике. +${UIUtils.formatRubies(5)}`);
    } else if (result && result.simulated) {
      UIUtils.showToast(this.app.stage, 'Паблик открывается только внутри VK');
    } else {
      UIUtils.showToast(this.app.stage, 'Вступление отменено');
    }
  }

  showRubyAd() {
    const stage = this.app.stage;
    stage.sortableChildren = true;
    const modal = new AdModal(this.app, this.economy, () => this._saveToLocalStorage(), RUBY_AD_REWARD, 'Получение рубинов через:');
    modal.zIndex = 9999999;
    stage.addChild(modal);
  }

  async inviteFriends() {
    const vk = getPlatform();
    const result = await vk.invite();
    if (result && result.success && !result.simulated) {
      // Раз в день: иначе окно приглашения становится бесплатным краном рубинов.
      if (!vault.takeInviteReward()) {
        UIUtils.showToast(this.app.stage, 'Приглашение отправлено');
        return;
      }
      if (this.economy) this.economy.addGems(INVITE_FALLBACK_GEMS);
      this._saveToLocalStorage();
      UIUtils.showToast(this.app.stage, `+${UIUtils.formatRubies(INVITE_FALLBACK_GEMS)} за приглашение друзей!`);
    } else if (result && result.simulated) {
      UIUtils.showToast(this.app.stage, 'Приглашения доступны внутри VK');
    } else {
      UIUtils.showToast(this.app.stage, 'Приглашение отменено');
    }
  }

  _spawnRewardCat(level) {
    if (!this.grid) return false;
    const slot = this.grid.getFreeSlotIndex ? this.grid.getFreeSlotIndex() : -1;
    if (slot < 0) {
      const gems = Math.max(5, Number(level) * 2);
      if (this.economy) this.economy.addGems(gems);
      UIUtils.showToast(this.app.stage, `Поле полно — +${UIUtils.formatRubies(gems)} вместо котика`);
      return false;
    }
    // Подарок слабее котов из лотка остался бы без пары.
    const cat = new Cat(Math.max(this.economy ? this.economy.getSpawnLevel() : 1, Number(level) || 1), slot);
    this.grid.addCat(cat, slot);
    if (this.dragSystem && typeof this.dragSystem.makeDraggable === 'function') {
      this.dragSystem.makeDraggable(cat);
    }
    if (this.spawnSystem && typeof this.spawnSystem._animateBounce === 'function') {
      this.spawnSystem._animateBounce(cat);
    }
    if (level > this.maxCatLevel) {
      this.maxCatLevel = level;
      if (this.catDeck) this.catDeck.updateMaxLevel(this.maxCatLevel);
    }
    if (this.economy) this.economy.recalcAfterMerge();
    eventBus.emit('CAT_SPAWNED', { level, reward: true });
    return true;
  }

  restartTutorial() {
    localStorage.removeItem('cat_empire_tutorial_done');
    if (this.tutorialOverlay && this.tutorialOverlay.parent) {
      this.tutorialOverlay.parent.removeChild(this.tutorialOverlay);
      this.tutorialOverlay.destroy();
      this.tutorialOverlay = null;
    }
    this.tutorialOverlay = new Tutorial(this.app, () => {
      console.log('🎓 Обучение завершено!');
    });
    this.tutorialOverlay.zIndex = 99990;
    this.gameContainer.addChild(this.tutorialOverlay);
  }
}

export default Game;
