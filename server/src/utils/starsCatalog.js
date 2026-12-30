/**
 * Каталог покупок за Telegram Stars (TASK-114).
 *
 * Цены живут на СЕРВЕРЕ и только здесь. Клиент присылает идентификатор товара, а
 * не сумму: иначе достаточно поправить одно число в консоли, чтобы купить пак за
 * одну звезду. Ровно по той же причине количество рубинов берётся отсюда, а не из
 * ответа клиента.
 *
 * Валюта — XTR. Для неё Telegram требует ровно одну позицию в `prices`, а сумма
 * указывается в целых звёздах (не в сотых долях, как у обычных валют).
 */

export const STARS_CATALOG = {
  gems_pack_10: { id: 'gems_pack_10', title: 'Горсть рубинов', description: '10 рубинов — два авто-слияния', stars: 50, rubies: 10 },
  gems_pack_50: { id: 'gems_pack_50', title: 'Кошель рубинов', description: '50 рубинов', stars: 200, rubies: 50 },
  gems_pack_150: { id: 'gems_pack_150', title: 'Ларь рубинов', description: '150 рубинов', stars: 500, rubies: 150 },
  gems_pack_450: { id: 'gems_pack_450', title: 'Сокровищница', description: '450 рубинов', stars: 1200, rubies: 450 },
  gems_pack_1400: { id: 'gems_pack_1400', title: 'Казна империи', description: '1400 рубинов', stars: 3000, rubies: 1400 },
  starter_tribute_5: { id: 'starter_tribute_5', title: 'Ларец первого трона', description: '80 рубинов и двойной доход на час', stars: 150, rubies: 80, boosterMs: 60 * 60 * 1000 },
  offer_rescue: { id: 'offer_rescue', title: 'Сундук спасения', description: '60 рубинов и 2 часа двойного дохода', stars: 100, rubies: 60, boosterMs: 2 * 60 * 60 * 1000 },
  edict_seven_nights: { id: 'edict_seven_nights', title: 'Указ семи ночей', description: 'Двойной доход на семь дней и паёк рубинов', stars: 250, rubies: 40, edict: true },
  perm_income_x2: { id: 'perm_income_x2', title: 'Золотой трон', description: 'Двойной доход навсегда', stars: 1200, rubies: 0 },
  perm_auto_merge: { id: 'perm_auto_merge', title: 'Кот-помощник', description: 'Авто-слияние бесплатно навсегда', stars: 1900, rubies: 0 },
  perm_offline: { id: 'perm_offline', title: 'Ночной дозор', description: 'Офлайн-доход 100% за 24 часа', stars: 600, rubies: 0 },
  season_pass: { id: 'season_pass', title: 'Царский пропуск', description: 'Платные награды сезона', stars: 900, rubies: 0 },
  piggy_bank: { id: 'piggy_bank', title: 'Котокопилка', description: '150 рубинов из копилки', stars: 300, rubies: 150 },
  deal_day: { id: 'deal_day', title: 'Сделка дня', description: '200 рубинов, 5 билетов и час двойного дохода', stars: 420, rubies: 200 },
  deal_feast: { id: 'deal_feast', title: 'Царский пир', description: '1100 рубинов, 30 билетов и сутки двойного дохода', stars: 2300, rubies: 1100 },
  deal_pharaoh: { id: 'deal_pharaoh', title: 'Клад фараона', description: '2400 рубинов, 80 билетов и 3 дня двойного дохода', stars: 4600, rubies: 2400 },
  deal_empire: { id: 'deal_empire', title: 'Вся империя', description: '5200 рубинов, 200 билетов и неделя двойного дохода', stars: 9000, rubies: 5200 },
  perm_noads: { id: 'perm_noads', title: 'Без рекламы', description: 'Награды без просмотра роликов, до 10 в день', stars: 900, rubies: 0 },
  deck_royal: { id: 'deck_royal', title: 'Рубашка «Царская»', description: 'Колода карт только за звёзды', stars: 550, rubies: 0 },
  cup_ticket: { id: 'cup_ticket', title: 'Билет турнира', description: 'Приз турнира этой недели вдвое', stars: 700, rubies: 0 }
};

/** @returns {Object|null} товар каталога или null, если такого нет. */
export function findStarsItem(itemId) {
  const key = String(itemId || '');
  return Object.prototype.hasOwnProperty.call(STARS_CATALOG, key) ? STARS_CATALOG[key] : null;
}

export default STARS_CATALOG;
