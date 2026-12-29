// Bringing players back and asking for money without nagging. Pure functions over the wallet.
import { add, adFree } from './meta.js';

/** Rewarded ads a day. Without a limit nobody has a reason to buy anything. */
export const AD_CAP = 5;
export const adsLeft = (w, day) => AD_CAP - (w.ads.day === day ? w.ads.n : 0);
export function useAd(w, day) {
  if (w.ads.day !== day) w.ads = { day, n: 0 };
  w.ads.n += 1;
}

/** Full-screen ads leave newcomers alone, then follow every third game. */
export const AD_AFTER = 10;
export const showAd = (w) => !adFree(w) && w.games >= AD_AFTER && w.games % 3 === 0;

export const WELCOME_AFTER = 3;
export const WELCOME = { coins: 100, hint: 3, freeze: 1 };
/** Call once per launch. @returns {object|null} the present for coming back after a break */
export function visit(w, day) {
  const away = w.lastDay == null ? 0 : day - w.lastDay;
  w.lastDay = day;
  if (away < WELCOME_AFTER) return null;
  add(w, WELCOME);
  return WELCOME;
}

/** A streak this long is worth saving. */
export const SAVE_FROM = 3;
export function saveStreak(w, streak) {
  if (w.saves < 1) return false;
  w.saves -= 1;
  w.streak = streak;
  return true;
}

/**
 * At most one suggestion on a result screen. Each is offered once, except the streak.
 * @returns {'streak'|'remind'|'starter'|'favorite'|'noads'|null}
 */
export function nextCard(w, { lost = 0, inVk, paid, notifications, favorite }) {
  if (lost >= SAVE_FROM && (w.saves > 0 || paid)) return 'streak';
  if (inVk && !notifications && !w.seen.remind && w.wins >= 1) return 'remind';
  if (paid && !w.seen.starter && w.wins >= 3 && !w.perks.bought.includes('starter')) return 'starter';
  if (inVk && !favorite && !w.seen.favorite && w.games >= 5) return 'favorite';
  // Right after a full-screen ad is when removing them is worth something; one time in four is enough.
  if (paid && !adFree(w) && w.games > AD_AFTER && w.games % 12 === 4) return 'noads';
  return null;
}
