/**
 * Царский пропуск: сезон личный, 30 дней; покупка даёт свежие 30. Опыт = слияния.
 * Награды: { rubies } | { boosterMin } | { coinsMin } (доход за столько минут) | { cat: уровней ниже максимума }.
 */
export const XP_PER_TIER = 150;

export const PASS_TIERS = Array.from({ length: 20 }, (_, i) => {
  const tier = i + 1;
  let free = null;
  if (tier % 4 === 0) free = { rubies: 5 };
  else if (tier % 4 === 2) free = { coinsMin: 15 };
  let paid;
  if (tier === 20) paid = { rubies: 100 };
  else if (tier % 5 === 0) paid = { cat: 2 };
  else if (tier % 5 === 3) paid = { boosterMin: 60 };
  else if (tier % 2 === 0) paid = { coinsMin: 60 };
  else paid = { rubies: 20 };
  return { tier, free, paid };
});

export const SEASON_MS = 30 * 24 * 60 * 60 * 1000;

export function tierForXp(xp) {
  return Math.min(PASS_TIERS.length, Math.floor((Number(xp) || 0) / XP_PER_TIER));
}

export function seasonDaysLeft(until, now = Date.now()) {
  return Math.max(1, Math.ceil((until - now) / 86400000));
}
