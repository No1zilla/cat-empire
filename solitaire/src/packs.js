// Everything sold for VK voices. One list for the client (display) and the server (price and grant).
// give: consumables, applied once. days / hours / noAds: perks the server remembers.
export const PACKS = {
  starter: { group: 'deal', title: 'Набор новичка', note: 'Один раз', price: 5, once: true, hours: 1, give: { coins: 600, leaves: 25, energy: 30, freeze: 5, hint: 10, joker: 2, shuffle: 2 } },
  jack: { group: 'deal', title: 'Тайник валета', note: 'Щит и турниры без взноса 1 час', price: 13, hours: 1, give: { coins: 1200, leaves: 50, energy: 60, freeze: 3, hint: 5, joker: 2, shuffle: 2 } },
  queen: { group: 'deal', title: 'Клад королевы', note: 'Щит и турниры без взноса 4 часа', price: 25, hours: 4, give: { coins: 2500, leaves: 100, energy: 120, freeze: 8, hint: 12, joker: 6, shuffle: 6 } },
  king: { group: 'deal', title: 'Сундук короля', note: 'Щит и турниры без взноса 12 часов', price: 50, hours: 12, give: { coins: 6000, leaves: 250, energy: 300, freeze: 20, hint: 30, joker: 15, shuffle: 15 } },
  pass: { group: 'perk', title: 'Билет на 30 дней', note: 'Награды ×2, платный ряд сезона, без рекламы', price: 30, days: 30, give: {} },
  ticket: { group: 'perk', title: 'Билет конкурса', note: 'Второй ряд наград до конца недели', price: 15, ticket: true, give: {} },
  noads: { group: 'perk', title: 'Без рекламы', note: 'Навсегда', price: 20, once: true, noAds: true, give: {} },
  saves3: { group: 'streak', title: 'Защита серии ×3', note: 'Проигрыш не обнулит серию побед', price: 5, give: { saves: 3 } },
  coins300: { group: 'coins', title: '300 монет', price: 4, give: { coins: 300 } },
  coins900: { group: 'coins', title: '900 монет', price: 10, give: { coins: 900 } },
  coins2000: { group: 'coins', title: '2000 монет', price: 20, give: { coins: 2000 } },
  coins4500: { group: 'coins', title: '4500 монет', note: 'Выгодно', price: 40, give: { coins: 4500 } },
  coins10000: { group: 'coins', title: '10 000 монет', note: 'Лучшая цена', price: 80, give: { coins: 10000 } }
};

/** @param {Array<{item:string,created:number}>} orders oldest first */
export function perksFrom(orders) {
  const perks = { passUntil: 0, freeEntryUntil: 0, shieldUntil: 0, noAds: false, bought: [], tickets: [] };
  for (const { item, created } of orders) {
    const pack = Object.hasOwn(PACKS, item) && PACKS[item];
    if (!pack) continue;
    if (pack.days) perks.passUntil = Math.max(perks.passUntil, created) + pack.days * 86400000;
    for (const key of pack.hours ? ['freeEntryUntil', 'shieldUntil'] : []) {
      perks[key] = Math.max(perks[key], created) + pack.hours * 3600000;
    }
    if (pack.ticket) perks.tickets.push(Math.floor((Math.floor(created / 86400000) + 3) / 7));
    if (pack.noAds) perks.noAds = true;
    if (pack.once && !perks.bought.includes(item)) perks.bought.push(item);
  }
  return perks;
}
