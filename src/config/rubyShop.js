import { RUBY_PACKS, OFFERS, getProduct } from './shopCatalog.js';

export { RUBY_PACKS };

export const STARTER_PACK = OFFERS.starter;
export const EDICT_PACK = OFFERS.edict;

export function getRubyPack(itemId) {
  return getProduct(itemId);
}

export const INCOME_BOOSTER_MS = 30 * 60 * 1000;
export const INCOME_BOOSTER_MULTIPLIER = 2;
export const RUBY_AD_REWARD = 5;

/** Ларец — разовый IAP. Ролик рядом, не вместо кассы и не вместо +5. */
export const STARTER_TRIBUTE_ACTIONS = ['votes', 'ad', 'later'];

/** Нет рубинов на «Соединить»: сначала ролик, потом казна. */
export const OUT_OF_RUBIES_ACTIONS = ['ad', 'shop', 'close'];

export default {
  RUBY_PACKS,
  getRubyPack,
  INCOME_BOOSTER_MS,
  INCOME_BOOSTER_MULTIPLIER,
  RUBY_AD_REWARD
};
