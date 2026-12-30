import { getCatData } from '../utils/catVisuals.js';
import { BALANCE } from '../config/balance.js';
import { eventBus } from '../utils/EventBus.js';

// Класс управления экономикой (Простая цена: 10 + totalCatsBought, ровно +1 монета за покупку)
export class Economy {
  constructor(grid) {
    this.grid = grid;
    this.coins = 0;
    this.gems = 0;
    this.totalCatsBought = 0;
    this.totalMerges = 0;
    this.incomePerSecond = 0;
    this.incomeMultiplier = 1;
    this.mintPercent = 0;
    this._ticker = null;
    this.onUpdate = null; // (coins, gems, incomePerSecond) => void
  }

  // Простая понятная цена: 10 монет + 1 монета за каждую совершённую покупку (каждый клик +1!)
  getCatCost() {
    return BALANCE.calculateCatCost(this.totalCatsBought);
  }

  // Установить начальный баланс и счётчики статистики с умной авто-регенерацией
  setBalance(coins, gems, totalCatsBought = 0, totalMerges = 0) {
    this.coins = Number(coins) || 0;
    this.gems = Number(gems) || 0;
    let bought = Number(totalCatsBought) || 0;

    this.totalCatsBought = bought;
    this.totalMerges = Number(totalMerges) || 0;

    this._recalcIncome();
    this._notify();
  }

  // Пересчитать общий пассивный доход в секунду со всех котиков на сетке
  _recalcIncome() {
    let totalIncome = 0;
    if (this.grid && Array.isArray(this.grid.slots)) {
      this.grid.slots.forEach((cat) => {
        if (cat !== null && cat.level) {
          // Доход котика уровня N = 2^(level - 1)
          const catData = getCatData(cat.level);
          totalIncome += catData.income;
        }
      });
    }
    this.incomePerSecond = Math.floor(totalIncome * (this.incomeMultiplier || 1) * (1 + (this.mintPercent || 0) / 100));
  }

  /**
   * Монетный двор и ×2 ставятся вместе, оповещение одно. По отдельности первое оповещение видело
   * ещё старый множитель, снова звало пересчёт, и покупка ×2 кончалась переполнением стека.
   */
  setBuffs(mintPercent = 0, multiplier = 1) {
    this.mintPercent = Math.max(0, Number(mintPercent) || 0);
    this.incomeMultiplier = Math.max(1, Number(multiplier) || 1);
    this._recalcIncome();
    this._notify();
  }

  // Запустить секундомер начисления оффлайн/онлайн пассивного дохода
  startTicker() {
    this.stopTicker();
    this._ticker = setInterval(() => {
      this.coins += this.incomePerSecond;
      this._recalcIncome();
      this._notify();
    }, 1000);
  }

  // Остановить тикер
  stopTicker() {
    if (this._ticker) {
      clearInterval(this._ticker);
      this._ticker = null;
    }
  }

  // Оповестить подписчиков (например, HUD) об изменении состояния
  _notify() {
    if (typeof this.onUpdate === 'function') {
      this.onUpdate(this.coins, this.gems, this.incomePerSecond);
    }
  }

  // Проверка доступности средств
  canAfford(cost) {
    return this.coins >= cost;
  }

  // Списать средства
  spend(coins = 0, gems = 0, meta = {}) {
    if (!this.canAfford(coins)) {
      throw new Error('Недостаточно монет');
    }
    this.coins -= coins;
    this.gems -= gems;
    if (coins > 0) eventBus.emit('COINS_SPENT', { coins, ...(meta || {}) });
    this._notify();
  }

  // Начисление гемов
  addGems(amount = 0) {
    this.gems += Number(amount) || 0;
    this._notify();
  }

  // Списание гемов
  spendGems(amount = 0) {
    if (this.gems < amount) {
      throw new Error('Недостаточно рубинов');
    }
    this.gems -= Number(amount);
    this._notify();
  }

  // Пересчёт дохода после merge или спавна
  recalcAfterMerge() {
    this._recalcIncome();
    this._notify();
  }
}

export default Economy;
