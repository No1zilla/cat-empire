/** Траты рубинов и колесо. Без стоков паки некуда тратить. */

export const RUBY_SINKS = [
  { id: 'coins_1h', cost: 15, reward: { coinsMin: 60 }, title: 'Мешок монет', hint: 'доход за 1 час', icon: 'coin' },
  { id: 'coins_8h', cost: 60, reward: { coinsMin: 480 }, title: 'Воз монет', hint: 'доход за 8 часов', icon: 'coin' },
  { id: 'boost_30m', cost: 10, reward: { boosterMin: 30 }, title: 'Ускорение', hint: '×2 на 30 минут', icon: 'bolt' },
  { id: 'boost_4h', cost: 45, reward: { boosterMin: 240 }, title: 'Долгое ускорение', hint: '×2 на 4 часа', icon: 'bolt' },
  { id: 'cat_box', cost: 30, reward: { cat: 2 }, title: 'Ящик с котом', hint: 'кот на 2 уровня ниже лучшего', icon: 'basket' }
];

export const WHEEL_COST = 10;
export const WHEEL_PAID_LIMIT = 10;

/** Веса в сумме 100 — они же проценты, которые показываем игроку. */
export const WHEEL = [
  { weight: 30, reward: { coinsMin: 10 }, label: '10 мин дохода', short: '10 мин', color: 0x4aa3ff },
  { weight: 24, reward: { rubies: 3 }, label: '3 рубина', short: '3', color: 0xff5c7a },
  { weight: 18, reward: { boosterMin: 15 }, label: '×2 на 15 мин', short: '×2', color: 0xffb020 },
  { weight: 14, reward: { coinsMin: 60 }, label: 'час дохода', short: '1 час', color: 0x36c98f },
  { weight: 8, reward: { rubies: 10 }, label: '10 рубинов', short: '10', color: 0xa766ff },
  { weight: 5, reward: { cat: 2 }, label: 'кот', short: 'кот', color: 0xff8a3d },
  { weight: 1, reward: { rubies: 100 }, label: '100 рубинов', short: '100', color: 0xffd23f }
];

export function spinWheel(random = Math.random) {
  let roll = random() * 100;
  for (let i = 0; i < WHEEL.length; i++) {
    roll -= WHEEL[i].weight;
    if (roll < 0) return i;
  }
  return WHEEL.length - 1;
}
