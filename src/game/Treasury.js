/**
 * «Царский клад»: ход события недели и собранные реликвии.
 *
 * Свой ключ в облаке, рядом с хранилищем покупок: реликвии покупаются за рубины и обязаны
 * переживать смену телефона и сброс прогресса. Слияние только «вверх»: собранное не пропадает,
 * забранная награда второй раз не выдаётся.
 */
import { getPlatform } from '../platform/index.js';
import { getLocalDateKey } from './DailyRewards.js';
import { weekId } from '../config/week.js';
import { EVENT_THEMES, EVENT_STEPS, RARITY, RELICS, RELIC_SETS, DROP } from '../config/treasury.js';

const LOCAL_KEY = 'cat_empire_treasury_v1';
export const TREASURY_KEY = 'cat_empire_treasury';
/** Слияния идут по несколько в секунду, а у VK есть предел на число записей. */
const PUSH_DELAY = 15000;

const fresh = () => ({
  v: 1,
  week: { id: 0, n: 0, claimed: [] },
  items: [],
  sets: [],
  // since — слияний без находки; date и count — находки за сегодня.
  drops: { since: 0, date: '', count: 0 }
});

const union = (a, b) => [...new Set([...(a || []), ...(b || [])])].sort((x, y) => x - y);

export const themeFor = (id) => EVENT_THEMES[((id % EVENT_THEMES.length) + EVENT_THEMES.length) % EVENT_THEMES.length];

/** Неделя из будущего — это переведённые часы: такую не принимаем, иначе она застрянет навсегда. */
function shape(raw, now = Date.now()) {
  const base = fresh();
  if (!raw || typeof raw !== 'object') return base;
  const week = { ...base.week, ...(raw.week || {}) };
  return {
    v: 1,
    week: week.id > weekId(now) + 1 ? base.week : { id: week.id, n: Number(week.n) || 0, claimed: union(week.claimed) },
    items: union(raw.items).filter((i) => RELICS[i]),
    sets: union(raw.sets).filter((i) => RELIC_SETS[i]),
    drops: { ...base.drops, ...(raw.drops || {}) }
  };
}

export function mergeTreasury(a, b, now = Date.now()) {
  const x = shape(a, now);
  const y = shape(b, now);
  let week = x.week.id >= y.week.id ? x.week : y.week;
  if (x.week.id === y.week.id) {
    week = { id: x.week.id, n: Math.max(x.week.n, y.week.n), claimed: union(x.week.claimed, y.week.claimed) };
  }
  let drops = x.drops.date >= y.drops.date ? x.drops : y.drops;
  if (x.drops.date === y.drops.date) {
    drops = { date: x.drops.date, since: Math.max(x.drops.since, y.drops.since), count: Math.max(x.drops.count, y.drops.count) };
  }
  return { v: 1, week, items: union(x.items, y.items), sets: union(x.sets, y.sets), drops };
}

function memoryStorage() {
  const map = {};
  return {
    getItem: (k) => (k in map ? map[k] : null),
    setItem: (k, v) => { map[k] = String(v); }
  };
}

export class TreasuryService {
  constructor({ storage, platform, random } = {}) {
    this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : memoryStorage());
    this.platform = platform || null;
    this.random = random || (() => Math.random());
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

  /** Локально сразу, в облако — пачкой. */
  _touch() {
    this._save();
    if (this._timer || typeof window === 'undefined') return;
    this._timer = setTimeout(() => this.push().catch(() => {}), PUSH_DELAY);
  }

  async push() {
    clearTimeout(this._timer);
    this._timer = null;
    this._save();
    // Пока облако не прочитано, писать нельзя: затрём собранное на другом устройстве.
    if (!this._synced && !(await this.pull())) return false;
    return Boolean(await this._cloud().storageSet(TREASURY_KEY, this.data));
  }

  async pull() {
    const res = await this._cloud().storageGet([TREASURY_KEY]).catch(() => null);
    if (!res) return false;
    this.data = mergeTreasury(this.data, res[TREASURY_KEY]);
    this._save();
    this._synced = true;
    return true;
  }

  // --- Событие недели ---

  week(now = Date.now()) {
    const id = weekId(now);
    const saved = this.data.week;
    // На неделю назад не откатываемся: часы у двух телефонов расходятся у самой полуночи.
    if (id > saved.id || saved.id - id > 1) this.data.week = { id, n: 0, claimed: [] };
    return this.data.week;
  }

  theme(now = Date.now()) {
    return themeFor(this.week(now).id);
  }

  progress(kind, amount = 1, now = Date.now()) {
    const theme = this.theme(now);
    const top = theme.targets[theme.targets.length - 1];
    const week = this.week(now);
    if (theme.kind !== kind || week.n >= top) return;
    week.n = Math.min(top, week.n + Math.max(0, Number(amount) || 0));
    this._touch();
  }

  stepReady(step, now = Date.now()) {
    const week = this.week(now);
    return Boolean(EVENT_STEPS[step]) && week.n >= this.theme(now).targets[step] && !week.claimed.includes(step);
  }

  /** @returns награда ступени ({ coinsMin, rubies, boosterMin, found }) или null. */
  claimStep(step, now = Date.now()) {
    if (!this.stepReady(step, now)) return null;
    this.week(now).claimed.push(step);
    const { relic, spare = 0, ...reward } = EVENT_STEPS[step];
    if (relic) {
      const found = relic === 'royal'
        ? RELICS.findIndex((r, i) => r.rarity === 'royal' && !this.has(i))
        : this._pickLoot();
      if (found < 0) reward.rubies = (reward.rubies || 0) + spare;
      else {
        this.data.items = union(this.data.items, [found]);
        reward.found = found;
      }
    }
    this._touch();
    return reward;
  }

  // --- Реликвии ---

  has(i) {
    return this.data.items.includes(i);
  }

  _add(i) {
    this.data.items = union(this.data.items, [i]);
    this._touch();
  }

  /** Случайная из недостающих обычных и редких; -1 — все уже есть. */
  _pickLoot() {
    const pool = RELICS.map((r, i) => ({ i, weight: this.has(i) ? 0 : RARITY[r.rarity].weight })).filter((p) => p.weight);
    let roll = this.random() * pool.reduce((sum, p) => sum + p.weight, 0);
    for (const p of pool) {
      roll -= p.weight;
      if (roll < 0) return p.i;
    }
    return pool.length ? pool[pool.length - 1].i : -1;
  }

  /** Зовётся на каждое слияние. @returns номер найденной реликвии или null. */
  rollDrop(now = Date.now()) {
    const drops = this.data.drops;
    const today = getLocalDateKey(now);
    if (drops.date !== today) {
      drops.date = today;
      drops.count = 0;
    }
    drops.since += 1;
    this._touch();
    if (drops.count >= DROP.perDay) return null;
    const due = this.data.items.length
      ? drops.since >= DROP.pity || this.random() < DROP.chance
      : drops.since >= DROP.firstAt;
    if (!due) return null;
    const found = this._pickLoot();
    if (found < 0) return null;
    drops.since = 0;
    drops.count += 1;
    this._add(found);
    return found;
  }

  price(i) {
    return RARITY[RELICS[i].rarity].price;
  }

  /** Отметить купленной; рубины списывает вызывающий. */
  buy(i) {
    if (!RELICS[i] || this.has(i)) return false;
    this._add(i);
    return true;
  }

  setOwned(s) {
    return RELIC_SETS[s].items.filter((i) => this.has(i)).length;
  }

  setDone(s) {
    return this.setOwned(s) === RELIC_SETS[s].items.length;
  }

  setReady(s) {
    return this.setDone(s) && !this.data.sets.includes(s);
  }

  /** @returns рубины за набор или 0. */
  claimSet(s) {
    if (!this.setReady(s)) return 0;
    this.data.sets = union(this.data.sets, [s]);
    this._touch();
    return RELIC_SETS[s].rubies;
  }

  /** Прибавка к доходу в процентах: действует, пока набор собран, то есть всегда. */
  incomeBonus() {
    return RELIC_SETS.reduce((sum, set, s) => sum + (this.setDone(s) ? set.income : 0), 0);
  }

  readySteps(now = Date.now()) {
    return EVENT_STEPS.filter((_, step) => this.stepReady(step, now)).length;
  }

  readySets() {
    return RELIC_SETS.filter((_, s) => this.setReady(s)).length;
  }

  claimable(now = Date.now()) {
    return this.readySteps(now) + this.readySets();
  }
}

export const treasury = new TreasuryService();
export default treasury;
