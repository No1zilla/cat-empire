import assert from 'node:assert';
import { TreasuryService, mergeTreasury, themeFor, TREASURY_KEY } from '../../src/game/Treasury.js';
import { EVENT_THEMES, EVENT_STEPS, RELICS, RELIC_SETS, DROP } from '../../src/config/treasury.js';
import { weekId, weekStart } from '../../src/config/week.js';
import { Economy } from '../../src/game/Economy.js';

function memoryStorage() {
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); }
  };
}

function memoryCloud() {
  const map = {};
  return {
    map,
    storageGet: async ([key]) => (map[key] ? { [key]: JSON.parse(map[key]) } : {}),
    storageSet: async (key, value) => { map[key] = JSON.stringify(value); return true; }
  };
}

const service = (random = () => 0.5, extra = {}) => new TreasuryService({ storage: memoryStorage(), random, ...extra });

/** Неделя с нужным видом заданий, середина вторника. */
function weekOf(kind, after = 2900) {
  let id = after;
  while (themeFor(id).kind !== kind) id++;
  return weekStart(id) + 36 * 3600000;
}

export async function runTreasuryTests() {
  console.log('🧪 Тестирование царского клада: событие недели и реликвии...');

  // Каталог цельный: каждая реликвия ровно в одном наборе, в каждом есть царская.
  assert.deepStrictEqual(RELIC_SETS.flatMap((s) => s.items).sort((a, b) => a - b), RELICS.map((_, i) => i));
  RELIC_SETS.forEach((set) => assert.strictEqual(set.items.filter((i) => RELICS[i].rarity === 'royal').length, 1));
  EVENT_THEMES.forEach((theme) => assert.strictEqual(theme.targets.length, EVENT_STEPS.length));

  // Темы идут по кругу, неделя меняется в понедельник по Москве.
  const start = weekStart(3000);
  assert.strictEqual(weekId(start), 3000);
  assert.strictEqual(themeFor(3000).id, themeFor(3000 + EVENT_THEMES.length).id);
  assert.notStrictEqual(themeFor(3000).id, themeFor(3001).id);

  // Считается только задание этой недели, ступень забирается один раз.
  const now = weekOf('merges');
  const t = service();
  t.progress('wheel', 5, now);
  assert.strictEqual(t.week(now).n, 0);
  t.progress('merges', 39, now);
  assert.strictEqual(t.claimStep(0, now), null, 'рано');
  t.progress('merges', 1, now);
  assert.strictEqual(t.claimable(now), 1);
  assert.deepStrictEqual(t.claimStep(0, now), { coinsMin: 30 });
  assert.strictEqual(t.claimStep(0, now), null, 'второй раз не дают');
  t.progress('merges', 100000, now);
  assert.strictEqual(t.week(now).n, 500, 'дальше последней ступени не считаем');
  assert.deepStrictEqual(t.claimStep(1, now), { rubies: 5, boosterMin: 30 });
  const loot = t.claimStep(2, now);
  assert.ok(RELICS[loot.found].rarity !== 'royal' && t.has(loot.found));
  const royal = t.claimStep(3, now);
  assert.strictEqual(RELICS[royal.found].rarity, 'royal');
  assert.strictEqual(royal.rubies, 10);

  // Следующая неделя начинается с нуля; реликвии остаются.
  const later = now + 7 * 86400000;
  assert.strictEqual(t.week(later).n, 0);
  assert.strictEqual(t.data.items.length, 2);

  // Всё собрано — вместо реликвии рубины.
  const full = service();
  RELICS.forEach((_, i) => full.buy(i));
  full.progress('merges', 500, now);
  assert.deepStrictEqual(full.claimStep(2, now), { rubies: 5 });
  assert.deepStrictEqual(full.claimStep(3, now), { rubies: 25 });

  // Слияния: первая находка на 25-м, не больше двух в сутки, царские не падают.
  const d = service(() => 0.999);
  for (let i = 1; i < DROP.firstAt; i++) assert.strictEqual(d.rollDrop(now), null);
  assert.notStrictEqual(d.rollDrop(now), null);
  for (let i = 1; i < DROP.pity; i++) assert.strictEqual(d.rollDrop(now), null);
  assert.notStrictEqual(d.rollDrop(now), null, 'гарантия');
  for (let i = 0; i < DROP.pity * 2; i++) assert.strictEqual(d.rollDrop(now), null, 'суточный предел');
  assert.notStrictEqual(d.rollDrop(now + 86400000), null, 'назавтра снова падает');
  const lucky = service(() => 0);
  for (let day = 0; day < 40; day++) {
    for (let i = 0; i < DROP.firstAt; i++) lucky.rollDrop(now + day * 86400000);
  }
  assert.strictEqual(lucky.data.items.length, 9, 'все, кроме трёх царских');
  assert.ok(lucky.data.items.every((i) => RELICS[i].rarity !== 'royal'));

  // Наборы: награда один раз, прибавка к доходу навсегда.
  const s = service();
  assert.strictEqual(s.claimSet(0), 0);
  RELIC_SETS[0].items.forEach((i) => assert.strictEqual(s.buy(i), true));
  assert.strictEqual(s.buy(0), false, 'купленное второй раз не продаётся');
  assert.strictEqual(s.incomeBonus(), 3);
  assert.strictEqual(s.claimSet(0), 40);
  assert.strictEqual(s.claimSet(0), 0);
  assert.strictEqual(s.incomeBonus(), 3);

  // Прибавка поднимает доход, но не цену котов и не уровень нового.
  const economy = new Economy({ slots: [{ level: 8 }] });
  economy.setBuffs(0, 1);
  const base = economy.incomePerSecond;
  const cost = economy.getCatCost();
  economy.bonusPercent = 12;
  economy.setBuffs(0, 1);
  assert.strictEqual(economy.incomePerSecond, Math.floor(base * 1.12));
  assert.strictEqual(economy.getCatCost(), cost);
  assert.strictEqual(economy.getSpawnLevel(), 1);

  // Слияние облака: только вверх, забранное не выдаётся снова.
  const id = weekId(now);
  const a = { week: { id, n: 120, claimed: [0] }, items: [1, 2], sets: [], drops: { since: 5, date: '2026-12-30', count: 1 } };
  const b = { week: { id, n: 80, claimed: [1] }, items: [2, 7], sets: [1], drops: { since: 9, date: '2026-12-31', count: 2 } };
  const m = mergeTreasury(a, b, now);
  assert.deepStrictEqual(m.week, { id, n: 120, claimed: [0, 1] });
  assert.deepStrictEqual(m.items, [1, 2, 7]);
  assert.deepStrictEqual(m.sets, [1]);
  assert.strictEqual(m.drops.count, 2);
  assert.deepStrictEqual(mergeTreasury(b, a, now), m);
  assert.strictEqual(mergeTreasury(a, { week: { id: id - 1, n: 999, claimed: [] } }, now).week.n, 120);
  assert.strictEqual(mergeTreasury(a, { week: { id: id + 50, n: 1 } }, now).week.id, id, 'неделя из переведённых часов не принимается');
  assert.deepStrictEqual(mergeTreasury(a, undefined, now).items, [1, 2]);

  // Два устройства через облако; пустое облако не стирает собранное.
  const cloud = memoryCloud();
  const phone = service(undefined, { platform: cloud });
  const tablet = service(undefined, { platform: cloud });
  phone.buy(3);
  assert.strictEqual(await phone.push(), true);
  tablet.buy(4);
  await tablet.push();
  await phone.pull();
  assert.deepStrictEqual(phone.data.items, [3, 4]);
  const silent = service(undefined, { platform: { storageGet: async () => null, storageSet: async () => { throw new Error('писать нельзя'); } } });
  assert.strictEqual(await silent.push(), false);

  // Самое полное состояние далеко укладывается в 4096 байт на ключ.
  full.week(now).claimed.push(0, 1);
  [0, 1, 2].forEach((n) => full.claimSet(n));
  await (async () => {
    const big = memoryCloud();
    full.platform = big;
    await full.push();
    assert.ok(Buffer.byteLength(big.map[TREASURY_KEY]) < 600, big.map[TREASURY_KEY]);
  })();

  console.log('  ✅ Событие по неделям, реликвии, наборы и облако сходятся');
}
