/**
 * Каталог покупок за деньги (голоса VK / Telegram Stars).
 *
 * Цены повторены на сервере (server/src/utils/vkPayments.js и starsCatalog.js):
 * клиент присылает только id. Расхождение ловит tests/unit/shop.test.js.
 */

export const RUBY_PACKS = [
  { id: 'gems_pack_10', rubies: 10, votes: 1, stars: 50, title: 'Горсть', hint: '2 авто-слияния', icon: 'ruby' },
  { id: 'gems_pack_50', rubies: 50, votes: 4, stars: 200, title: 'Кошель', hint: '+25% рубинов', icon: 'ruby' },
  { id: 'gems_pack_150', rubies: 150, votes: 10, stars: 500, title: 'Ларь', hint: '+50% рубинов', icon: 'chest' },
  { id: 'gems_pack_450', rubies: 450, votes: 25, stars: 1200, title: 'Сокровищница', hint: '+80% · берут чаще', icon: 'chest' },
  { id: 'gems_pack_1400', rubies: 1400, votes: 65, stars: 3000, title: 'Казна империи', hint: '+115% · самый выгодный', icon: 'chest' }
];

const HOUR = 60 * 60 * 1000;

export const OFFERS = {
  starter: {
    id: 'starter_tribute_5', rubies: 80, votes: 5, stars: 150, boosterMs: HOUR,
    title: 'Ларец первого трона', hint: '80 рубинов и час ×2 · один раз', icon: 'chest'
  },
  rescue: {
    id: 'offer_rescue', rubies: 60, votes: 3, stars: 100, boosterMs: 2 * HOUR,
    title: 'Сундук спасения', hint: '60 рубинов и 2 часа ×2 · раз в день', icon: 'gift'
  },
  edict: {
    id: 'edict_seven_nights', rubies: 40, votes: 8, stars: 250, edict: true,
    title: 'Указ семи ночей', hint: '×2 на 7 дней и паёк 8 рубинов в день', icon: 'crown'
  },
  throne: {
    id: 'perm_income_x2', rubies: 0, votes: 25, stars: 1200, perm: 'x2',
    title: 'Золотой трон', hint: 'двойной доход навсегда', icon: 'crown'
  },
  helper: {
    id: 'perm_auto_merge', rubies: 0, votes: 40, stars: 1900, perm: 'auto',
    title: 'Кот-помощник', hint: '«Соединить» бесплатно навсегда', icon: 'gift'
  },
  night: {
    id: 'perm_offline', rubies: 0, votes: 12, stars: 600, perm: 'offline',
    title: 'Ночной дозор', hint: 'офлайн-доход 100% за 24 часа', icon: 'clan'
  },
  pass: {
    id: 'season_pass', rubies: 0, votes: 20, stars: 900, pass: true,
    title: 'Царский пропуск', hint: 'платная дорожка наград на 30 дней', icon: 'crown'
  },
  piggy: {
    id: 'piggy_bank', rubies: 150, votes: 7, stars: 300, piggy: true,
    title: 'Котокопилка', hint: '150 рубинов за 7 голосов, когда полна', icon: 'piggy'
  }
};

export const ALL_PRODUCTS = [...RUBY_PACKS, ...Object.values(OFFERS)];

export function getProduct(id) {
  return ALL_PRODUCTS.find((p) => p.id === id) || null;
}

export function votesWord(n) {
  const abs = Math.abs(Number(n) || 0);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (mod10 === 1 && mod100 !== 11) return 'голос';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'голоса';
  return 'голосов';
}

export default { RUBY_PACKS, OFFERS, ALL_PRODUCTS, getProduct, votesWord };
