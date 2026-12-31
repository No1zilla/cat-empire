/**
 * Косынка и дурак. Ставок нет намеренно: рубины покупают монеты, поэтому любая ставка
 * была бы ставкой на купленное. Партия стоит билет, победа даёт фиксированный приз.
 */
export const FREE_TICKETS_PER_DAY = 5;
export const TICKET_PACK = { count: 5, cost: 15 };
export const FREE_UNDOS = 3;
export const PRICES = { undo: 1, hint: 2, joker: 10, peek: 8 };

/** coinsMin — приз «за столько минут дохода», xp — очки пропуска. */
export const PRIZES = {
  klondike: { coinsMin: 30, xp: 10 },
  klondikeDraw: { coinsMin: 5, xp: 1 },
  durak: { coinsMin: 15, xp: 5 },
  durakDraw: { coinsMin: 5, xp: 1 }
};

export const CARD_BACKS = [
  { id: '', title: 'Лапка', cost: 0 },
  { id: 'kitten', title: 'Котёнок', cost: 40, cat: 2 },
  { id: 'wizard', title: 'Чародей', cost: 80, cat: 10 },
  { id: 'emperor', title: 'Император', cost: 150, cat: 15 },
  // Только за голоса — товар deck_royal из лавки.
  { id: 'royal', title: 'Царская', cost: 0, cat: 14, product: 'deck_royal' }
];
