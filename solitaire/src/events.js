// The reasons to come back: weekly contest, daily tasks, expedition, the house, tournament chest.
// Pure functions over the wallet, so they are testable and can move to the server later.
import { add, hasPass } from './meta.js';

export const weekOf = (ms) => Math.floor((Math.floor(ms / 86400000) + 3) / 7);

/** Contest of the week: points to reach, the free reward and the one behind the ticket. */
export const TRACK = [
  { at: 100, free: { coins: 40 }, paid: { coins: 150, joker: 1 } },
  { at: 300, free: { hint: 2 }, paid: { freeze: 3, shuffle: 2 } },
  { at: 600, free: { coins: 80 }, paid: { coins: 300, leaves: 40 } },
  { at: 1000, free: { joker: 1 }, paid: { joker: 4, shield: 1 } },
  { at: 1600, free: { coins: 150 }, paid: { coins: 700, leaves: 80 } },
  { at: 2400, free: { shuffle: 2, leaves: 30 }, paid: { coins: 1500, joker: 5, shield: 3 } }
];

const TASKS = [
  { id: 'wins', title: 'Выиграй 3 партии', need: 3, count: (r) => r.win, give: { coins: 80, leaves: 15 } },
  { id: 'duels', title: 'Сыграй 3 дуэли', need: 3, count: (r) => r.duel, give: { coins: 50, hint: 2 } },
  { id: 'cards', title: 'Собери 60 карт в косынке', need: 60, count: (r) => (r.family === 'k' ? r.score : 0), give: { coins: 60, shuffle: 1 } },
  { id: 'peaks', title: 'Убери 40 карт в «Трёх пиках»', need: 40, count: (r) => (r.family === 'p' ? r.score : 0), give: { coins: 60, leaves: 20 } },
  { id: 'spider', title: 'Собери 3 ряда в «Пауке»', need: 3, count: (r) => (r.family === 's' ? r.score : 0), give: { joker: 1, leaves: 15 } },
  { id: 'ice', title: 'Заморозь соперника 2 раза', need: 2, count: (r) => r.freezes, give: { freeze: 2, coins: 30 } }
];

/** Three tasks a day, the same for everyone. */
export const tasksFor = (day) => [0, 1, 2].map((i) => TASKS[(day + i * 2) % TASKS.length]);

/** Expedition: a step costs energy, which lies under the kings and also comes back with time. */
export const CHAPTERS = ['Заснеженный перевал', 'Старый порт', 'Виноградники', 'Горная обсерватория', 'Пустынный базар', 'Маяк на краю света'];
export const STEPS = 5;
export const STEP_COST = 10;
export const ENERGY_CAP = 100;
const HOUR = 3600000;

/** One energy an hour while below the cap. */
export function refill(w, now = Date.now()) {
  if (!w.energyAt) w.energyAt = now;
  const hours = Math.floor((now - w.energyAt) / HOUR);
  if (hours <= 0) return;
  if (w.energy < ENERGY_CAP) w.energy = Math.min(ENERGY_CAP, w.energy + hours);
  w.energyAt += hours * HOUR;
}
export const stepReward = (step) =>
  step % STEPS === STEPS - 1 ? { coins: 200, joker: 2, leaves: 50 } : [{ coins: 30 }, { leaves: 10 }, { hint: 2 }, { coins: 50 }][step % STEPS];

export const HOUSE = [
  ['path', '🪨', 'Дорожка', 40], ['flowers', '🌷', 'Клумба', 60], ['tree', '🌳', 'Яблоня', 90], ['bench', '🪑', 'Скамейка', 120],
  ['lamp', '🏮', 'Фонарь', 150], ['pond', '⛲', 'Фонтан', 220], ['dog', '🐕', 'Пёс', 280], ['swing', '🛝', 'Качели', 340],
  ['car', '🚗', 'Машина', 450], ['house', '🏡', 'Новый дом', 700]
].map(([id, emoji, title, price]) => ({ id, emoji, title, price }));

export const CHEST_EVERY = 7;
export const CHEST = { coins: 400, joker: 3, shuffle: 3, leaves: 100 };

/** Starts a new day or week when the old one is over. */
export function roll(w, day, week, now = Date.now()) {
  refill(w, now);
  const month = monthOf(now);
  const slot = Math.floor(now / BLITZ_MS);
  if (w.season.month !== month) w.season = { month, points: 0, free: [], paid: [] };
  if (w.blitz.slot !== slot) w.blitz = { slot, count: 0, claimed: [] };
  if (w.race.day !== Math.floor(now / 86400000)) w.race = { day: Math.floor(now / 86400000), km: 0, claimed: false };
  if (w.tasks.day !== day) w.tasks = { day, done: {}, claimed: [] };
  if (w.contest.week !== week) w.contest = { week, points: 0, free: [], paid: [] };
  return w;
}

/** @param {{win:boolean,duel:boolean,family:string,score:number,max:number,freezes:number}} r one finished game */
export function track(w, r, day, week) {
  roll(w, day, week);
  // A game abandoned before any card went home moves nothing.
  if (!r.win && !r.score) return { points: 0, leaves: 0, energy: 0 };
  const points = Math.round((r.score / r.max) * 60) + (r.win ? 40 : 0);
  const leaves = r.win ? 8 : 2;
  w.contest.points += points;
  w.season.points += points;
  w.blitz.count += { kings: r.kings ?? 0, score: r.score, win: Number(r.win) }[blitzOf(w.blitz.slot).unit];
  w.race.km = Math.min(RACE_GOAL, w.race.km + (r.win ? 5 : 1));
  w.leaves += leaves;
  for (const task of tasksFor(day)) w.tasks.done[task.id] = Math.min(task.need, (w.tasks.done[task.id] ?? 0) + Number(task.count(r)));
  const energy = (r.kings ?? 0) * 2;
  w.energy += energy;
  return { points, leaves, energy };
}

export function claimTask(w, id, day) {
  const task = tasksFor(day).find((t) => t.id === id);
  if (!task || w.tasks.day !== day || w.tasks.claimed.includes(id) || (w.tasks.done[id] ?? 0) < task.need) return null;
  w.tasks.claimed.push(id);
  add(w, task.give);
  return task.give;
}

export const hasTicket = (w, week) => (w.perks.tickets ?? []).includes(week);

export function claimTrack(w, i, row, week) {
  const node = TRACK[i];
  if (!node || w.contest.week !== week || w.contest.points < node.at || w.contest[row].includes(i)) return null;
  if (row === 'paid' && !hasTicket(w, week)) return null;
  w.contest[row].push(i);
  add(w, node[row]);
  return node[row];
}

export function claimStep(w) {
  const step = w.expedition.claimed;
  refill(w);
  if (step >= CHAPTERS.length * STEPS || w.energy < STEP_COST) return null;
  w.energy -= STEP_COST;
  w.expedition.claimed += 1;
  add(w, stepReward(step));
  return stepReward(step);
}

export function build(w, id) {
  const item = HOUSE.find((h) => h.id === id);
  if (!item || w.house.includes(id)) return null;
  if (w.leaves < item.price) return 'poor';
  w.leaves -= item.price;
  w.house.push(id);
  return 'built';
}

/** Counts a finished tournament. @returns {object|null} the chest when the seventh closes */
export function tourneyDone(w) {
  w.tourneys += 1;
  if (w.tourneys % CHEST_EVERY) return null;
  add(w, CHEST);
  return CHEST;
}

/** How many rewards are waiting, for the badges on the home screen. */
export function waiting(w, day, week) {
  roll(w, day, week);
  return {
    tasks: tasksFor(day).filter((t) => !w.tasks.claimed.includes(t.id) && (w.tasks.done[t.id] ?? 0) >= t.need).length,
    contest: TRACK.reduce(
      (n, node, i) => n + (w.contest.points >= node.at ? Number(!w.contest.free.includes(i)) + Number(hasTicket(w, week) && !w.contest.paid.includes(i)) : 0),
      0
    ),
    expedition: w.expedition.claimed < CHAPTERS.length * STEPS ? Math.floor(w.energy / STEP_COST) : 0,
    season: SEASON.reduce((n, node, i) => n + (w.season.points >= node.at ? Number(!w.season.free.includes(i)) + Number(hasPass(w) && !w.season.paid.includes(i)) : 0), 0),
    blitz: blitzOf(w.blitz.slot).goals.filter((g, i) => w.blitz.count >= g && !w.blitz.claimed.includes(i)).length,
    race: Number(w.race.km >= RACE_GOAL && !w.race.claimed),
    house: HOUSE.filter((h) => !w.house.includes(h.id) && w.leaves >= h.price).length
  };
}

// ---------- season: a month-long ladder, the second row comes with the 30-day pass ----------

export const monthOf = (ms) => new Date(ms).getUTCFullYear() * 12 + new Date(ms).getUTCMonth();
export const SEASON = Array.from({ length: 10 }, (_, i) => ({
  at: (i + 1) * 500,
  free: [{ energy: 10 }, { coins: 50 }, { leaves: 20 }, { hint: 2 }, { energy: 20 }][i % 5],
  paid: [{ coins: 250 }, { joker: 3, energy: 20 }, { leaves: 80 }, { shuffle: 3, freeze: 3 }, { coins: 600, energy: 50 }][i % 5]
}));

export function claimSeason(w, i, row, month) {
  const node = SEASON[i];
  if (!node || w.season.month !== month || w.season.points < node.at || w.season[row].includes(i)) return null;
  if (row === 'paid' && !hasPass(w)) return null;
  w.season[row].push(i);
  add(w, node[row]);
  return node[row];
}

// ---------- blitz: a new short contest every three hours ----------

export const BLITZ_MS = 3 * 3600000;
const BLITZ = [
  { title: 'Королевский час', what: 'Открой королей', unit: 'kings', goals: [2, 5, 10] },
  { title: 'Листопад', what: 'Убери карты на место', unit: 'score', goals: [30, 80, 160] },
  { title: 'Ночные фонари', what: 'Выиграй партии', unit: 'win', goals: [1, 3, 5] }
];
export const BLITZ_PRIZES = [{ coins: 40 }, { energy: 15, leaves: 20 }, { coins: 150, joker: 1 }];
export const blitzOf = (slot) => BLITZ[slot % BLITZ.length];

export function claimBlitz(w, i, slot) {
  const b = w.blitz;
  if (b.slot !== slot || b.claimed.includes(i) || b.count < blitzOf(slot).goals[i]) return null;
  b.claimed.push(i);
  add(w, BLITZ_PRIZES[i]);
  return BLITZ_PRIZES[i];
}

// ---------- race: a day against four bots ----------

export const RACE_GOAL = 30; // kilometres
export const RACE_PRIZES = [{ coins: 150, joker: 2, leaves: 50 }, { coins: 80, leaves: 30 }, { coins: 40 }];
const RACERS = ['Бот Уточка', 'Бот Капитан', 'Бот Чайка', 'Бот Ветер'];

/** Bots move steadily through the day, each at a pace fixed by the date. */
export function standings(w, day, now = Date.now()) {
  const part = Math.min(1, Math.max(0, (now - day * 86400000) / 86400000));
  const bots = RACERS.map((name, i) => ({ name, km: Math.min(RACE_GOAL, Math.floor(part * (14 + ((day * 7 + i * 11) % 22)))) }));
  return [...bots, { name: 'Ты', km: w.race.km, me: true }].sort((a, b) => b.km - a.km || Number(b.me ?? 0) - Number(a.me ?? 0));
}

/** The prize is taken on crossing the line, for the place held at that moment. */
export function claimRace(w, day, now = Date.now()) {
  if (w.race.day !== day || w.race.claimed || w.race.km < RACE_GOAL) return null;
  const place = standings(w, day, now).findIndex((r) => r.me);
  w.race.claimed = true;
  const prize = RACE_PRIZES[place] ?? { coins: 30 };
  add(w, prize);
  return prize;
}
