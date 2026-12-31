/**
 * Всё, за что игрок платил, и то, что копится ради покупки: постоянные улучшения,
 * пропуск, копилка, колесо, очки недели.
 *
 * Живёт в облаке платформы отдельным ключом: купленное за деньги обязано
 * переживать смену телефона и сброс прогресса. Слияние только «вверх».
 */
import { getLocalDateKey } from './DailyRewards.js';
import { empireMeta } from './EmpireMeta.js';
import { incomeBoosterService } from './IncomeBooster.js';
import { getPlatform } from '../platform/index.js';
import { PASS_TIERS, SEASON_MS, tierForXp } from '../config/season.js';
import { weekId } from '../config/week.js';
import { FREE_TICKETS_PER_DAY } from '../config/minigames.js';

const LOCAL_KEY = 'cat_empire_vault_v1';
export const CLOUD_KEY = 'cat_empire_vault';
export const PIGGY_CAP = 150;
/** Сколько верим последнему «действует» от сервера, пока он молчит. */
export const SUB_CACHE_MS = 3 * 24 * 60 * 60 * 1000;
/** Что подписка даёт, пока действует. Купленное навсегда это не заменяет. */
const SUB_PERKS = ['auto', 'noads'];

const fresh = () => ({
  v: 1,
  perm: { x2: false, auto: false, offline: false, noads: false },
  pass: { season: '', until: 0, xp: 0, premium: false, free: [], paid: [] },
  piggy: { amount: 0, opens: 0 },
  wheel: { date: '', free: false, paid: 0 },
  rescueDate: '',
  inviteDate: '',
  week: { id: 0, score: 0 },
  klondike: { id: 0, score: 0 },
  starter: false,
  edict: 0,
  booster: 0,
  // Билеты в косынку и дурака. bought и spent только растут — так слияние не возвращает потраченное.
  games: { date: '', free: 0, bought: 0, spent: 0, backs: [], back: '' },
  // first — день первого запуска; daily — когда куплена сделка дня; ads — награды «без рекламы» за день.
  days: { first: '', daily: '', adDay: '', ads: 0 },
  cups: [],
  notify: '',
  // at — когда сервер отвечал в последний раз; paid — за какой день уже выданы рубины.
  sub: { at: 0, until: 0, id: '', pendingCancel: false, next: 0, paid: '' }
});

export const NO_ADS_PER_DAY = 10;

function memoryStorage() {
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); }
  };
}

function shape(raw) {
  const base = fresh();
  if (!raw || typeof raw !== 'object') return base;
  return {
    ...base,
    ...raw,
    perm: { ...base.perm, ...(raw.perm || {}) },
    pass: { ...base.pass, ...(raw.pass || {}) },
    piggy: { ...base.piggy, ...(raw.piggy || {}) },
    wheel: { ...base.wheel, ...(raw.wheel || {}) },
    week: { ...base.week, ...(raw.week || {}) },
    klondike: { ...base.klondike, ...(raw.klondike || {}) },
    games: { ...base.games, ...(raw.games || {}) },
    days: { ...base.days, ...(raw.days || {}) },
    sub: { ...base.sub, ...(raw.sub || {}) },
    cups: raw.cups || []
  };
}

const union = (a, b) => [...new Set([...(a || []), ...(b || [])])].sort((x, y) => x - y);

/** Очки недели: новая неделя главнее, внутри одной — больший счёт. */
const laterScore = (a, b) => (a.id === b.id ? { id: a.id, score: Math.max(a.score, b.score) } : a.id > b.id ? a : b);

export function mergeVaults(a, b) {
  const x = shape(a);
  const y = shape(b);
  const pass = x.pass.season === y.pass.season
    ? {
      season: x.pass.season,
      until: Math.max(x.pass.until, y.pass.until),
      xp: Math.max(x.pass.xp, y.pass.xp),
      premium: Boolean(x.pass.premium || y.pass.premium),
      free: union(x.pass.free, y.pass.free),
      paid: union(x.pass.paid, y.pass.paid)
    }
    : (x.pass.season > y.pass.season ? x.pass : y.pass);

  // Копилка: открытая после другой не должна «наполниться обратно».
  let piggy = x.piggy;
  if (y.piggy.opens > x.piggy.opens) piggy = y.piggy;
  else if (y.piggy.opens === x.piggy.opens) {
    piggy = { opens: x.piggy.opens, amount: Math.max(x.piggy.amount, y.piggy.amount) };
  }

  let wheel = x.wheel.date >= y.wheel.date ? x.wheel : y.wheel;
  if (x.wheel.date === y.wheel.date) {
    wheel = { date: x.wheel.date, free: x.wheel.free || y.wheel.free, paid: Math.max(x.wheel.paid, y.wheel.paid) };
  }

  let week = x.week.id >= y.week.id ? x.week : y.week;
  if (x.week.id === y.week.id) week = { id: x.week.id, score: Math.max(x.week.score, y.week.score) };

  const newer = x.games.date >= y.games.date ? x.games : y.games;
  const games = {
    date: newer.date,
    free: x.games.date === y.games.date ? Math.max(x.games.free, y.games.free) : newer.free,
    bought: Math.max(x.games.bought, y.games.bought),
    spent: Math.max(x.games.spent, y.games.spent),
    backs: [...new Set([...x.games.backs, ...y.games.backs])],
    back: x.games.back || y.games.back
  };

  const later = x.days.adDay >= y.days.adDay ? x.days : y.days;
  const days = {
    first: [x.days.first, y.days.first].filter(Boolean).sort()[0] || '',
    daily: x.days.daily > y.days.daily ? x.days.daily : y.days.daily,
    adDay: later.adDay,
    ads: x.days.adDay === y.days.adDay ? Math.max(x.days.ads, y.days.ads) : later.ads
  };

  // Подписка — единственное, что может кончиться: верим свежему ответу сервера, а не «большему».
  const sub = {
    ...(x.sub.at >= y.sub.at ? x.sub : y.sub),
    paid: x.sub.paid > y.sub.paid ? x.sub.paid : y.sub.paid
  };

  return {
    v: 1,
    perm: {
      x2: Boolean(x.perm.x2 || y.perm.x2),
      auto: Boolean(x.perm.auto || y.perm.auto),
      offline: Boolean(x.perm.offline || y.perm.offline),
      noads: Boolean(x.perm.noads || y.perm.noads)
    },
    pass,
    piggy,
    wheel,
    rescueDate: x.rescueDate > y.rescueDate ? x.rescueDate : y.rescueDate,
    inviteDate: x.inviteDate > y.inviteDate ? x.inviteDate : y.inviteDate,
    week,
    klondike: laterScore(x.klondike, y.klondike),
    starter: Boolean(x.starter || y.starter),
    edict: Math.max(x.edict || 0, y.edict || 0),
    booster: Math.max(x.booster || 0, y.booster || 0),
    games,
    days,
    cups: union(x.cups, y.cups),
    notify: [x.notify, y.notify].includes('on') ? 'on' : x.notify || y.notify || '',
    sub
  };
}

export class VaultService {
  constructor({ storage, platform, meta, booster } = {}) {
    this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
    this.platform = platform || null;
    this.meta = meta || empireMeta;
    this.booster = booster || incomeBoosterService;
    this._timer = null;
    this._synced = false;
    let raw = null;
    try { raw = JSON.parse(this.storage.getItem(LOCAL_KEY) || 'null'); } catch (e) {}
    this.data = shape(raw);
  }

  _cloud() {
    return this.platform || getPlatform();
  }

  _save() {
    try { this.storage.setItem(LOCAL_KEY, JSON.stringify(this.data)); } catch (e) {}
  }

  /** Локально сразу, в облако — пачкой: слияния идут по несколько в секунду. */
  _touch() {
    this._save();
    if (this._timer || typeof window === 'undefined') return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.push().catch(() => {});
    }, 4000);
  }

  /** Перенести в облачный снимок то, что исторически живёт в других местах. */
  _absorb() {
    const meta = this.meta.snapshot();
    this.data.starter = this.data.starter || Boolean(meta.starterTributeClaimed);
    this.data.edict = Math.max(this.data.edict, Number(meta.edictExpiresAt) || 0);
    this.data.booster = Math.max(this.data.booster, this.booster.getExpiresAt());
  }

  _restore(now = Date.now()) {
    if (this.data.starter && this.meta.starterOpen) this.meta.claimStarter();
    if (this.data.edict > now && this.data.edict > Number(this.meta.snapshot().edictExpiresAt || 0)) {
      this.meta.restoreEdict(this.data.edict);
    }
    if (this.data.booster > now && this.data.booster > this.booster.getExpiresAt()) {
      this.booster.activate(now, this.data.booster - now);
    }
  }

  async push() {
    this._absorb();
    this._save();
    // Пока облако не прочитано, писать нельзя: затрём купленное на другом устройстве.
    if (!this._synced && !(await this.pull())) return false;
    return Boolean(await this._cloud().storageSet(CLOUD_KEY, this.data));
  }

  async pull() {
    const res = await this._cloud().storageGet([CLOUD_KEY]).catch(() => null);
    // null — облако не ответило: ничего не пишем, чтобы не затереть покупки пустышкой.
    if (!res) return false;
    this._absorb();
    this.data = mergeVaults(this.data, res[CLOUD_KEY]);
    this._save();
    this._restore();
    this._synced = true;
    return true;
  }

  /** Действует ли улучшение: куплено навсегда или даётся подпиской. */
  has(perm) {
    return this.owns(perm) || (SUB_PERKS.includes(perm) && this.subActive());
  }

  /** Куплено навсегда. Лавка смотрит сюда: подписчик может купить насовсем. */
  owns(perm) {
    return Boolean(this.data.perm[perm]);
  }

  subActive(now = Date.now()) {
    return this.data.sub.until > now;
  }

  /** Ответ сервера о подписке. Молчание сервера сюда не попадает: остаётся прежнее. */
  setSubscription({ active, subscriptionId, pendingCancel, nextBillTime } = {}, now = Date.now()) {
    const next = active ? (Number(nextBillTime) || 0) * 1000 : 0;
    let until = active ? now + SUB_CACHE_MS : 0;
    // Отменённая не переживает оплаченный срок, даже если сервер потом не ответит.
    if (active && pendingCancel && next) until = Math.min(until, next);
    this.data.sub = {
      at: now,
      until,
      id: active ? String(subscriptionId || '') : '',
      pendingCancel: Boolean(active && pendingCancel),
      next,
      paid: this.data.sub.paid
    };
    this._touch();
  }

  /** true один раз в день, пока подписка действует. Перевод часов назад второй раз не даст. */
  takeSubRubies(now = Date.now()) {
    const today = getLocalDateKey(now);
    if (!this.subActive(now) || this.data.sub.paid >= today) return false;
    this.data.sub.paid = today;
    this._touch();
    return true;
  }

  grantPerm(perm) {
    this.data.perm[perm] = true;
    this._touch();
  }

  season(now = Date.now()) {
    if (now >= this.data.pass.until) {
      this.data.pass = { season: String(now), until: now + SEASON_MS, xp: 0, premium: false, free: [], paid: [] };
      this._touch();
    }
    return this.data.pass;
  }

  addXp(amount, now = Date.now()) {
    this.season(now).xp += Math.max(0, Number(amount) || 0);
    this._touch();
  }

  buyPass(now = Date.now()) {
    const pass = this.season(now);
    pass.premium = true;
    // Купил за два дня до конца — всё равно получает полные 30.
    pass.until = now + SEASON_MS;
    this._touch();
  }

  claimTier(tier, paid, now = Date.now()) {
    const pass = this.season(now);
    const row = PASS_TIERS[tier - 1];
    if (!row || tier > tierForXp(pass.xp)) return null;
    if (paid && !pass.premium) return null;
    const list = paid ? pass.paid : pass.free;
    const reward = paid ? row.paid : row.free;
    if (!reward || list.includes(tier)) return null;
    list.push(tier);
    this._touch();
    return reward;
  }

  claimableCount(now = Date.now()) {
    const pass = this.season(now);
    const reached = tierForXp(pass.xp);
    let count = 0;
    for (let t = 1; t <= reached; t++) {
      if (PASS_TIERS[t - 1].free && !pass.free.includes(t)) count++;
      if (pass.premium && !pass.paid.includes(t)) count++;
    }
    return count;
  }

  get piggy() {
    return this.data.piggy.amount;
  }

  get piggyFull() {
    return this.data.piggy.amount >= PIGGY_CAP;
  }

  feedPiggy(amount = 1) {
    if (this.piggyFull) return;
    this.data.piggy.amount = Math.min(PIGGY_CAP, this.data.piggy.amount + amount);
    this._touch();
  }

  openPiggy() {
    this.data.piggy = { amount: 0, opens: this.data.piggy.opens + 1 };
    this._touch();
  }

  wheelState(now = Date.now()) {
    const today = getLocalDateKey(now);
    if (this.data.wheel.date !== today) this.data.wheel = { date: today, free: false, paid: 0 };
    return this.data.wheel;
  }

  useWheel(paid, now = Date.now()) {
    const wheel = this.wheelState(now);
    if (paid) wheel.paid += 1;
    else wheel.free = true;
    this._touch();
  }

  rescueAvailable(now = Date.now()) {
    return this.data.rescueDate !== getLocalDateKey(now);
  }

  markRescueShown(now = Date.now()) {
    this.data.rescueDate = getLocalDateKey(now);
    this._touch();
  }

  /** Награда за приглашение — раз в день, иначе это бесплатный кран рубинов. */
  takeInviteReward(now = Date.now()) {
    const today = getLocalDateKey(now);
    if (this.data.inviteDate === today) return false;
    this.data.inviteDate = today;
    this._touch();
    return true;
  }

  gamesState(now = Date.now()) {
    const today = getLocalDateKey(now);
    const games = this.data.games;
    if (games.date !== today) {
      games.date = today;
      games.free = 0;
    }
    return games;
  }

  ticketsLeft(now = Date.now()) {
    const games = this.gamesState(now);
    return Math.max(0, FREE_TICKETS_PER_DAY - games.free) + Math.max(0, games.bought - games.spent);
  }

  /** Сначала сгорают бесплатные билеты, потом купленные. */
  useTicket(now = Date.now()) {
    if (!this.ticketsLeft(now)) return false;
    const games = this.gamesState(now);
    if (games.free < FREE_TICKETS_PER_DAY) games.free += 1;
    else games.spent += 1;
    this._touch();
    return true;
  }

  addTickets(count) {
    this.data.games.bought += count;
    this._touch();
  }

  ownsBack(id) {
    return !id || this.data.games.backs.includes(id);
  }

  setBack(id) {
    if (!this.data.games.backs.includes(id) && id) this.data.games.backs.push(id);
    this.data.games.back = id;
    this._touch();
  }

  dailyBought(now = Date.now()) {
    return this.data.days.daily === getLocalDateKey(now);
  }

  markDaily(now = Date.now()) {
    this.data.days.daily = getLocalDateKey(now);
    this._touch();
  }

  /** «Без рекламы» отдаёт награду сразу, но не бесконечно — иначе это кран рубинов. */
  takeAdReward(now = Date.now()) {
    const today = getLocalDateKey(now);
    const days = this.data.days;
    if (days.adDay !== today) {
      days.adDay = today;
      days.ads = 0;
    }
    if (days.ads >= NO_ADS_PER_DAY) return false;
    days.ads += 1;
    this._touch();
    return true;
  }

  hasCup(week) {
    return this.data.cups.includes(week);
  }

  buyCup(now = Date.now()) {
    const week = weekId(now);
    if (!this.data.cups.includes(week)) this.data.cups.push(week);
    this._touch();
  }

  /** true начиная со второго дня игры: в первый раз ничего лишнего не спрашиваем. */
  returning(now = Date.now()) {
    const today = getLocalDateKey(now);
    if (!this.data.days.first) {
      this.data.days.first = today;
      this._touch();
    }
    return this.data.days.first !== today;
  }

  setNotify(state) {
    this.data.notify = state;
    this._touch();
  }

  weekScore(now = Date.now()) {
    const id = weekId(now);
    if (this.data.week.id !== id) this.data.week = { id, score: 0 };
    return this.data.week;
  }

  addWeekScore(points = 1, now = Date.now()) {
    this.weekScore(now).score += points;
    this._touch();
  }

  /** Очки турнира косынки за эту неделю. */
  klondikeScore(now = Date.now()) {
    const id = weekId(now);
    if (this.data.klondike.id !== id) this.data.klondike = { id, score: 0 };
    return this.data.klondike;
  }

  addKlondikeScore(points, now = Date.now()) {
    this.klondikeScore(now).score += points;
    this._touch();
  }
}

export const vault = new VaultService();
export default vault;
