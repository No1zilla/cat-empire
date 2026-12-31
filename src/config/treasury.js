/**
 * «Царский клад»: событие недели и коллекция реликвий. Только числа и тексты.
 * Картинки реликвий рисует scripts/relic_art.mjs.
 */

/** Темы идут по кругу, по номеру недели. kind — что считаем, targets — четыре ступени. */
export const EVENT_THEMES = [
  { id: 'weddings', kind: 'merges', title: 'Кошачьи свадьбы', task: 'Соединяйте котиков', cat: 9, unit: ['слияние', 'слияния', 'слияний'], targets: [40, 120, 280, 500] },
  { id: 'newcomers', kind: 'buys', title: 'Новоселье', task: 'Заселяйте новых котиков', cat: 4, unit: ['котик', 'котика', 'котиков'], targets: [30, 100, 250, 500] },
  { id: 'cards', kind: 'cards', title: 'Карточный двор', task: 'Выигрывайте в косынку и дурака', cat: 14, unit: ['победа', 'победы', 'побед'], targets: [1, 3, 6, 10] },
  { id: 'fortune', kind: 'wheel', title: 'Неделя удачи', task: 'Крутите колесо удачи', cat: 7, unit: ['вращение', 'вращения', 'вращений'], targets: [1, 3, 5, 9] }
];

/**
 * Награды ступеней, одни на все темы. relic: 'loot' — случайная реликвия из тех, что падают
 * со слияний; 'royal' — царская. spare — рубины взамен, когда давать уже нечего.
 */
export const EVENT_STEPS = [
  { coinsMin: 30 },
  { rubies: 5, boosterMin: 30 },
  { relic: 'loot', spare: 5 },
  { rubies: 10, relic: 'royal', spare: 15 }
];

export const RARITY = {
  common: { title: 'Обычная', price: 40, weight: 4, edge: 0x3d8bff, source: 'Выпадает из слияний' },
  rare: { title: 'Редкая', price: 80, weight: 1, edge: 0x8b5cf6, source: 'Изредка выпадает из слияний' },
  royal: { title: 'Царская', price: 150, weight: 0, edge: 0xff9f2e, source: 'За всё событие недели' }
};

/** Порядок менять нельзя: в облаке лежат номера. Новое дописывать в конец. */
export const RELICS = [
  { art: 'relic_bowl', name: 'Золотая миска', rarity: 'common' },
  { art: 'relic_yarn', name: 'Царский клубок', rarity: 'common' },
  { art: 'relic_bell', name: 'Колокольчик', rarity: 'rare' },
  { art: 'relic_goldfish', name: 'Рыбка удачи', rarity: 'royal' },
  { art: 'relic_scroll', name: 'Свиток указов', rarity: 'common' },
  { art: 'relic_hourglass', name: 'Песочные часы', rarity: 'common' },
  { art: 'relic_amulet', name: 'Лунный амулет', rarity: 'rare' },
  { art: 'relic_crystal', name: 'Шар провидца', rarity: 'royal' },
  { art: 'relic_ring', name: 'Перстень-печать', rarity: 'common' },
  { art: 'relic_orb', name: 'Держава', rarity: 'common' },
  { art: 'relic_sceptre', name: 'Скипетр', rarity: 'rare' },
  { art: 'relic_catcrown', name: 'Корона Котофея', rarity: 'royal' }
];

/** Полный набор: рубины один раз и прибавка к доходу навсегда. */
export const RELIC_SETS = [
  { title: 'Дворцовые забавы', items: [0, 1, 2, 3], rubies: 40, income: 3 },
  { title: 'Мудрость звездочёта', items: [4, 5, 6, 7], rubies: 60, income: 4 },
  { title: 'Царские регалии', items: [8, 9, 10, 11], rubies: 100, income: 5 }
];

export const RELIC_ART = RELICS.map((r) => r.art);

/**
 * Выпадение из слияний. Первая реликвия гарантирована быстро, дальше — по шансу,
 * но не реже раза в pity слияний и не чаще perDay в сутки.
 */
export const DROP = { firstAt: 25, chance: 1 / 120, pity: 200, perDay: 2 };
