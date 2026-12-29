// Wallet, boosters, streaks, daily gift and cosmetics. Pure functions over a plain object.
// Stored on the device, so it can be edited by the player: anything sold for money
// has to be granted by the server (see server/app.js, `grants`).

export const DAILY = [
  { coins: 30 },
  { coins: 50 },
  { hint: 3 },
  { coins: 80 },
  { freeze: 2 },
  { coins: 120 },
  { coins: 250, freeze: 2, hint: 3 }
];

export const SHOP = [
  { id: 'freeze', title: 'Заморозка ×3', price: 150, give: { freeze: 3 } },
  { id: 'hint', title: 'Подсказки ×5', price: 100, give: { hint: 5 } },
  { id: 'joker', title: 'Джокер ×3', price: 250, give: { joker: 3 } },
  { id: 'shuffle', title: 'Перетасовка ×3', price: 200, give: { shuffle: 3 } },
  { id: 'energy', title: 'Энергия ×30', price: 150, give: { energy: 30 } },
  { id: 'shield', title: 'Щит на 1 час', price: 200, give: { shield: 1 } },
  { id: 'table-sapphire', title: 'Стол «Сапфир»', price: 400, skin: ['table', 'sapphire'] },
  { id: 'table-wine', title: 'Стол «Бордо»', price: 600, skin: ['table', 'wine'] },
  { id: 'back-ruby', title: 'Рубашка «Рубин»', price: 300, skin: ['back', 'ruby'] },
  { id: 'back-emerald', title: 'Рубашка «Малахит»', price: 500, skin: ['back', 'emerald'] }
];

export const fresh = () => ({
  coins: 150,
  freeze: 3,
  hint: 5,
  joker: 1,
  shuffle: 1,
  shieldUntil: 0,
  leaves: 0,
  tourneys: 0,
  tasks: { day: null, done: {}, claimed: [] },
  contest: { week: null, points: 0, free: [], paid: [] },
  expedition: { wins: 0, claimed: 0 },
  house: [],
  energy: 30,
  energyAt: 0,
  season: { month: null, points: 0, free: [], paid: [] },
  blitz: { slot: null, count: 0, claimed: [] },
  race: { day: null, km: 0, claimed: false },
  streak: 0,
  saves: 1,
  beaten: [], // rivals of «Поединок» already defeated once
  ads: { day: null, n: 0 },
  seen: {},
  lastDay: null,
  best: 0,
  wins: 0,
  games: 0,
  gift: { day: null, step: 0 },
  table: 'emerald',
  back: 'classic',
  owned: ['table-emerald', 'back-classic'],
  grants: [],
  perks: { passUntil: 0, freeEntryUntil: 0, noAds: false, bought: [] }
});

export const hasPass = (w, now = Date.now()) => w.perks.passUntil > now;
export const freeEntry = (w, now = Date.now()) => w.perks.freeEntryUntil > now;
export const shielded = (w, now = Date.now()) => Math.max(w.shieldUntil, w.perks.shieldUntil ?? 0) > now;
export const adFree = (w, now = Date.now()) => w.perks.noAds || hasPass(w, now);

export function load(storage) {
  try {
    const w = { ...fresh(), ...JSON.parse(storage.getItem('wallet') ?? '{}') };
    // Saves from before the classic back became the default.
    if (!w.owned.includes('back-classic')) {
      w.owned.push('back-classic');
      w.back = 'classic';
    }
    return w;
  } catch {
    return fresh();
  }
}

export const save = (storage, w) => storage.setItem('wallet', JSON.stringify(w));

/** A wallet nobody has used yet takes the server's copy: a new phone or cleared storage. @returns {boolean} */
export function restore(w, saved) {
  if (w.games || w.grants.length || !(saved?.games || saved?.grants?.length)) return false;
  Object.assign(w, load({ getItem: () => JSON.stringify(saved) }));
  return true;
}

export const dayNumber = (date = new Date()) =>
  Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);

export function add(w, give) {
  for (const k of ['coins', 'freeze', 'hint', 'joker', 'shuffle', 'leaves', 'energy', 'saves']) if (give[k]) w[k] += give[k];
  if (give.shield) w.shieldUntil = Math.max(w.shieldUntil, Date.now()) + give.shield * 3600000;
  return w;
}

/** Applies server grants once each, even if the server offers one again. @returns {number} new ones */
export function receive(w, grants) {
  const unseen = grants.filter((g) => !w.grants.includes(g.id));
  for (const g of unseen) add(w, g);
  w.grants = [...w.grants, ...unseen.map((g) => g.id)].slice(-200);
  return unseen.length;
}

/** Which gift is waiting today, or null if already taken. A missed day starts the week over. */
export function pendingGift(w, day) {
  if (w.gift.day === day) return null;
  const step = w.gift.day === day - 1 ? w.gift.step % DAILY.length : 0;
  return { step, give: DAILY[step] };
}

export function claimGift(w, day) {
  const gift = pendingGift(w, day);
  if (!gift) return null;
  add(w, gift.give);
  if (hasPass(w)) add(w, gift.give);
  w.gift = { day, step: gift.step + 1 };
  return gift;
}

export function record(w, result, { stake = false } = {}) {
  w.games += 1;
  let coins = result === 'draw' ? 15 : 5;
  if (result === 'win') {
    w.wins += 1;
    w.streak += 1;
    w.best = Math.max(w.best, w.streak);
    coins = (stake ? 40 : 20) + Math.min(w.streak - 1, 5) * 5;
  } else if (result === 'lose') {
    w.streak = 0;
  }
  if (hasPass(w)) coins *= 2;
  w.coins += coins;
  return coins;
}

/** Buys, or selects an already owned skin. @returns {'bought'|'selected'|'poor'|null} */
export function buy(w, id) {
  const item = SHOP.find((i) => i.id === id) ?? (w.owned.includes(id) ? { id, skin: id.split('-') } : null);
  if (!item) return null;
  if (item.skin && w.owned.includes(id)) {
    w[item.skin[0]] = item.skin[1];
    return 'selected';
  }
  if (w.coins < item.price) return 'poor';
  w.coins -= item.price;
  if (item.skin) {
    w.owned.push(id);
    w[item.skin[0]] = item.skin[1];
  } else {
    add(w, item.give);
  }
  return 'bought';
}

const RANKS = ['Новичок', 'Игрок', 'Картёжник', 'Мастер', 'Гроссмейстер', 'Легенда'];
/** Title shown next to the name; grows with wins. */
export function title(wins) {
  return RANKS[Math.min(RANKS.length - 1, [0, 3, 10, 25, 60, 150].filter((n) => wins >= n).length - 1)];
}
