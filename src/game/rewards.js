/** Выдача наград из пропуска, колеса и лавки за рубины. */
import { vault as defaultVault } from './Vault.js';
import { incomeBoosterService } from './IncomeBooster.js';
import { UIUtils } from '../utils/UIUtils.js';
import { getPlatform } from '../platform/index.js';

/** Ролик за награду. У купивших «Без рекламы» награда приходит сразу. */
export async function watchAd(vault = defaultVault) {
  if (!vault.has('noads')) return getPlatform().showRewardedAd();
  return vault.takeAdReward() ? { success: true, format: 'noads' } : { success: false, reason: 'noads_daily_limit' };
}

/** Монеты «за N минут дохода», с полом для новичка без котов. */
export function coinsForMinutes(incomePerSecond, minutes) {
  return Math.round(Math.max(Number(incomePerSecond) || 0, 2) * 60 * minutes);
}

export function describeReward(reward, incomePerSecond = 0) {
  if (!reward) return '';
  if (reward.rubies) return UIUtils.formatRubies(reward.rubies);
  if (reward.boosterMin) {
    return reward.boosterMin >= 60 ? `×2 на ${reward.boosterMin / 60} ч` : `×2 на ${reward.boosterMin} мин`;
  }
  if (reward.coinsMin) return `${UIUtils.formatNumber(coinsForMinutes(incomePerSecond, reward.coinsMin))} монет`;
  if (reward.cat) return 'кот в подарок';
  return '';
}

/**
 * @param spawnCat (level) => boolean — ставит кота на поле.
 * @returns {string} что получил игрок.
 */
export function applyReward(reward, { economy, maxCatLevel = 1, spawnCat, booster = incomeBoosterService, onBuffs, vault = defaultVault } = {}) {
  const text = describeReward(reward, economy ? economy.incomePerSecond : 0);
  if (reward.rubies) economy.addGems(reward.rubies);
  if (reward.coinsMin) {
    economy.coins += coinsForMinutes(economy.incomePerSecond, reward.coinsMin);
    economy.recalcAfterMerge();
  }
  if (reward.boosterMin) {
    booster.activate(Date.now(), reward.boosterMin * 60 * 1000, true);
    if (onBuffs) onBuffs();
    vault.push().catch(() => {});
  }
  if (reward.cat && spawnCat) spawnCat(Math.max(1, maxCatLevel - reward.cat));
  return text;
}
