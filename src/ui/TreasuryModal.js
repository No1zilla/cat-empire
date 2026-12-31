/** «Царский клад»: событие недели и коллекция реликвий. */
import { Container, Graphics, Rectangle } from 'pixi.js';
import { Panel, label, button, card, icon, catPic, rays, progressBar, gradient, UI, CONTENT_W } from './kit.js';
import UIIcons from '../utils/UIIcons.js';
import { UIUtils } from '../utils/UIUtils.js';
import { artSprite, getArt, loadArt } from '../utils/art.js';
import { EVENT_STEPS, RARITY, RELICS, RELIC_SETS, RELIC_ART } from '../config/treasury.js';
import { weekEndsIn } from '../config/week.js';
import { treasury } from '../game/Treasury.js';
import { vault } from '../game/Vault.js';
import { applyReward, coinsForMinutes } from '../game/rewards.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { eventBus } from '../utils/EventBus.js';
import { storageService } from '../services/StorageService.js';

const TILE_GAP = 6;
const TILE_W = (CONTENT_W - TILE_GAP * 3) / 4;
const TILE_H = 108;

export class TreasuryModal extends Panel {
  constructor(app, game, tab = 'week', onClose) {
    const ctx = { game, relic: null, clock: null };
    super(app, {
      title: 'ЦАРСКИЙ КЛАД',
      tabs: [{ id: 'week', label: 'Событие недели' }, { id: 'relics', label: 'Реликвии' }],
      tab,
      onClose,
      render: (content, tabId, panel) => {
        ctx.clock = null;
        if (tabId !== 'relics') renderWeek(content, panel, ctx);
        else if (ctx.relic === null) renderRelics(content, panel, ctx);
        else renderRelic(content, panel, ctx);
      }
    });
    this.ctx = ctx;
    this._clock = setInterval(() => {
      if (ctx.clock && !ctx.clock.destroyed) ctx.clock.text = timeLeft();
    }, 20000);
    if (RELIC_ART.some((name) => !getArt(name))) loadArt(RELIC_ART).then(() => this.refresh());
  }

  destroy(options) {
    clearInterval(this._clock);
    super.destroy(options);
  }
}

function timeLeft(ms = weekEndsIn()) {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return days ? `Ещё ${days} д ${hours} ч` : `Ещё ${hours} ч ${minutes % 60} мин`;
}

export function relicPic(i, size, { locked = false } = {}) {
  const sprite = artSprite(RELICS[i].art, size) || new Container();
  if (locked) {
    sprite.tint = 0x4a2e74;
    sprite.alpha = 0.34;
  }
  return sprite;
}

function place(parent, node, x, y, ax, ay) {
  if (ax !== undefined) node.anchor.set(ax, ay);
  node.position.set(x, y);
  parent.addChild(node);
  return node;
}

function tickMark(x, y, r = 14) {
  const box = new Container();
  const g = new Graphics();
  g.circle(0, 0, r).fill(0x2fbf6b).stroke({ color: 0xffffff, width: 2.5 });
  const tick = UIIcons.check(r * 1.4, 0xffffff);
  tick.position.set(-r * 0.7, -r * 0.68);
  box.addChild(g, tick);
  box.position.set(x, y);
  return box;
}

/** Плашка «золото на тёмном» — для счётчиков и отсчёта. */
function pill(text, { size = 13, fill = 0x2a1250 } = {}) {
  const box = new Container();
  const caption = label(text, { size, fill: '#fff3c9', weight: '900' });
  const w = caption.width + 22;
  const h = caption.height + 8;
  const g = new Graphics();
  g.roundRect(0, 0, w, h, h / 2).fill({ color: fill, alpha: 0.92 }).stroke({ color: 0xf0b843, width: 1.5 });
  box.addChild(g);
  place(box, caption, w / 2, h / 2, 0.5, 0.5);
  return { box, caption, w, h };
}

async function save(panel, ctx) {
  const { game } = ctx;
  try {
    await storageService.persistCurrency({ gems: game.economy.gems, coins: game.economy.coins });
    await treasury.push();
    await vault.push();
  } catch (e) {}
  game._saveToLocalStorage();
}

// --- Событие недели ---

function hero(theme) {
  const box = new Container();
  const h = 144;
  box.addChild(card(CONTENT_W, h, { dark: true, highlight: true, radius: 20 }));
  const glow = rays(66, 0xffd86b, 0.3);
  glow.position.set(70, h / 2);
  box.addChild(glow);
  const cat = catPic(theme.cat, 128);
  if (cat) place(box, cat, 70, h / 2);
  place(box, label(theme.title, { size: 22, fill: '#fff3c9', weight: '900', outline: 0x3d1a70, fit: 206 }), 142, 18);
  place(box, label(theme.task, { size: 13, fill: UI.white, wrap: 206 }), 142, 52);
  const left = pill(timeLeft());
  left.box.position.set(142, h - 40);
  box.addChild(left.box);
  return { box, h, clock: left.caption };
}

/** Картинки и подписи наград ступени. */
function rewardChips(step, done, ips) {
  const reward = EVENT_STEPS[step];
  const chips = [];
  if (reward.coinsMin) chips.push([icon('coin', 28), UIUtils.formatNumber(coinsForMinutes(ips, reward.coinsMin))]);
  if (reward.rubies) chips.push([icon('ruby', 28), String(reward.rubies)]);
  if (reward.boosterMin) chips.push([icon('bolt', 28), `×2 · ${reward.boosterMin} мин`]);
  if (reward.relic === 'loot') chips.push([icon('relics', 34), 'реликвия']);
  if (reward.relic === 'royal') {
    const next = RELICS.findIndex((r, i) => r.rarity === 'royal' && !treasury.has(i));
    // Царские уже все собраны — показываем рубины, которые дадут взамен.
    if (next >= 0 && !done) chips.push([relicPic(next, 36), 'царская']);
    else if (next < 0) chips.push([icon('ruby', 28), `+${reward.spare}`]);
    else chips.push([icon('relics', 34), 'царская']);
  }
  const box = new Container();
  let x = 0;
  chips.forEach(([pic, text]) => {
    place(box, pic, x + 16, 0);
    const caption = place(box, label(text, { size: 13, weight: '900' }), x + 35, 0, 0, 0.5);
    x += 44 + caption.width;
  });
  // Три награды подряд не должны наезжать на кнопку.
  if (x > 190) box.scale.set(190 / x);
  return box;
}

function renderWeek(content, panel, ctx) {
  const theme = treasury.theme();
  const week = treasury.week();
  const ips = ctx.game.economy.incomePerSecond;
  const top = theme.targets[theme.targets.length - 1];

  const banner = hero(theme);
  content.addChild(banner.box);
  ctx.clock = banner.clock;

  let y = banner.h + 14;
  const bar = progressBar(CONTENT_W, 24, week.n / top, 0xff9f2e);
  bar.position.set(0, y);
  content.addChild(bar);
  place(content, label(`${week.n} из ${top} ${UIUtils.plural(top, ...theme.unit)}`, { size: 13, fill: UI.white, weight: '900', outline: 0x6f3a14 }), CONTENT_W / 2, y + 12, 0.5, 0.5);
  y += 34;

  const rowH = Math.min(80, (panel.contentH - y - 18) / EVENT_STEPS.length);
  EVENT_STEPS.forEach((_, step) => {
    const target = theme.targets[step];
    const done = week.claimed.includes(step);
    const ready = treasury.stepReady(step);
    const box = new Container();
    box.position.set(0, y);
    const h = rowH - 8;
    box.addChild(card(CONTENT_W, h, { highlight: ready }));

    if (done) box.addChild(tickMark(26, h / 2, 15));
    else {
      const medal = new Graphics();
      medal.circle(26, h / 2, 16).fill(gradient(0xa66bf0, 0x5b2aa8)).stroke({ color: 0xf0b843, width: 2.5 });
      box.addChild(medal);
    }
    place(box, label(`${target} ${UIUtils.plural(target, ...theme.unit)}`, { size: 14, weight: '900', fill: done ? UI.dim : UI.text }), 52, 7);
    if (!done) place(box, label(String(step + 1), { size: 16, fill: '#fff3c9', weight: '900' }), 26, h / 2, 0.5, 0.5);
    const chips = rewardChips(step, done, ips);
    chips.position.set(50, h - 22);
    chips.alpha = done ? 0.5 : 1;
    box.addChild(chips);

    if (ready) {
      box.addChild(button(CONTENT_W - 108, h / 2 - 20, 98, 40, 'Забрать', UI.green, async () => {
        const reward = treasury.claimStep(step);
        if (!reward) return;
        const { found, ...plain } = reward;
        applyReward(plain, { economy: ctx.game.economy, onBuffs: () => ctx.game._applyIncomeBuffs() });
        ctx.game._applyIncomeBuffs();
        eventBus.emit('REWARD_CLAIMED', plain);
        eventTracker.track('week_event_claimed', { theme: theme.id, step: step + 1, relic: found ?? -1 });
        panel.toast(found === undefined ? 'Награда получена!' : `Новая реликвия: ${RELICS[found].name}!`);
        panel.refresh();
        await save(panel, ctx);
      }, { size: 15 }));
    } else {
      const state = done ? 'Получено' : `${week.n} / ${target}`;
      place(box, label(state, { size: 13, weight: '900', fill: done ? UI.income : UI.dim }), CONTENT_W - 16, h / 2, 1, 0.5);
    }
    content.addChild(box);
    y += rowH;
  });
  place(content, label('В понедельник начнётся новое событие', { size: 11, fill: UI.dim }), CONTENT_W / 2, y + 6, 0.5, 0.5);
}

// --- Реликвии ---

function tile(i, panel, ctx) {
  const relic = RELICS[i];
  const owned = treasury.has(i);
  const box = new Container();
  const g = new Graphics();
  g.roundRect(0, 3, TILE_W, TILE_H, 14).fill(owned ? 0x9a5410 : 0xb08d68);
  g.roundRect(0, 0, TILE_W, TILE_H, 14).fill(owned ? RARITY[relic.rarity].edge : 0xd9b27c);
  g.roundRect(2.5, 2.5, TILE_W - 5, TILE_H - 5, 12).fill(owned ? gradient(0xfffbe0, 0xffd978) : gradient(0xfbf1dc, 0xe9d3a8));
  if (!owned) g.circle(TILE_W - 11, 11, 4).fill(RARITY[relic.rarity].edge);
  box.addChild(g);
  if (owned) {
    const glow = rays(34, 0xffffff, 0.55);
    glow.position.set(TILE_W / 2, 40);
    box.addChild(glow);
  }
  place(box, relicPic(i, 66, { locked: !owned }), TILE_W / 2, 40);
  if (owned) {
    place(box, label(relic.name, { size: 11, weight: '900', align: 'center', wrap: TILE_W - 8 }), TILE_W / 2, TILE_H - 18, 0.5, 0.5);
  } else {
    const price = pill(String(treasury.price(i)), { size: 12, fill: 0x5b34a0 });
    const gem = icon('ruby', 16);
    const x = (TILE_W - price.w - 16) / 2;
    price.box.position.set(x, TILE_H - 30);
    place(box, gem, x + price.w + 9, TILE_H - 30 + price.h / 2);
    box.addChild(price.box);
    place(box, icon('lock', 20), TILE_W / 2, 42);
  }
  box.label = `Реликвия ${relic.name}`;
  box.eventMode = 'static';
  box.cursor = 'pointer';
  box.interactiveChildren = false;
  box.hitArea = new Rectangle(0, 0, TILE_W, TILE_H);
  box.on('pointertap', (e) => {
    e.stopPropagation();
    ctx.relic = i;
    panel.refresh();
  });
  return box;
}

function renderRelics(content, panel, ctx) {
  const total = treasury.data.items.length;
  content.addChild(card(CONTENT_W, 44, { dark: true, highlight: true }));
  place(content, label(`Собрано ${total} из ${RELICS.length}`, { size: 16, fill: '#fff3c9', weight: '900' }), 16, 22, 0, 0.5);
  const bonus = pill(`Доход +${treasury.incomeBonus()}% навсегда`, { fill: 0x1c6a3c });
  bonus.box.position.set(CONTENT_W - bonus.w - 10, 22 - bonus.h / 2);
  content.addChild(bonus.box);

  const blockH = Math.min(162, (panel.contentH - 52) / RELIC_SETS.length);
  RELIC_SETS.forEach((set, s) => {
    const y = 54 + s * blockH;
    const block = new Container();
    block.position.set(0, y);
    place(block, label(set.title, { size: 15, weight: '900', fill: UI.gold }), 4, 0);
    const prize = place(block, label(`Весь набор: +${set.income}% дохода и ${set.rubies}`, { size: 11, fill: UI.dim }), 4, 19);
    place(block, icon('ruby', 14), prize.x + prize.width + 9, 26);

    if (treasury.setReady(s)) {
      block.addChild(button(CONTENT_W - 118, 1, 118, 32, 'Забрать', UI.green, async () => {
        const rubies = treasury.claimSet(s);
        if (!rubies) return;
        ctx.game.economy.addGems(rubies);
        ctx.game._applyIncomeBuffs();
        eventBus.emit('REWARD_CLAIMED', { rubies });
        eventTracker.track('relic_set_claimed', { set: s + 1, rubies });
        panel.toast(`Набор «${set.title}» собран: +${UIUtils.formatRubies(rubies)}`);
        panel.refresh();
        await save(panel, ctx);
      }, { size: 14 }));
    } else if (treasury.data.sets.includes(s)) {
      block.addChild(tickMark(CONTENT_W - 16, 17, 13));
    } else {
      place(block, label(`${treasury.setOwned(s)} / ${set.items.length}`, { size: 14, weight: '900', fill: UI.dim }), CONTENT_W - 6, 17, 1, 0.5);
    }

    set.items.forEach((i, n) => {
      const node = tile(i, panel, ctx);
      node.position.set(n * (TILE_W + TILE_GAP), 37);
      block.addChild(node);
    });
    content.addChild(block);
  });
}

function renderRelic(content, panel, ctx) {
  const i = ctx.relic;
  const relic = RELICS[i];
  const rarity = RARITY[relic.rarity];
  const set = RELIC_SETS.find((s) => s.items.includes(i));
  const owned = treasury.has(i);
  const cx = CONTENT_W / 2;

  content.addChild(button(0, 0, 130, 36, 'К коллекции', UI.grey, () => {
    ctx.relic = null;
    panel.refresh();
  }, { size: 14 }));

  const stage = new Container();
  stage.position.set(0, 46);
  stage.addChild(card(CONTENT_W, 270, { dark: true, highlight: true, radius: 22 }));
  const glow = rays(128, 0xffd86b, owned ? 0.36 : 0.16);
  glow.position.set(cx, 135);
  stage.addChild(glow);
  place(stage, relicPic(i, 200, { locked: false }), cx, 135);
  const tag = pill(rarity.title, { fill: rarity.edge });
  tag.box.position.set(14, 14);
  stage.addChild(tag.box);
  if (owned) stage.addChild(tickMark(CONTENT_W - 30, 30, 16));
  content.addChild(stage);

  place(content, label(relic.name, { size: 24, weight: '900', fit: CONTENT_W }), cx, 344, 0.5, 0.5);
  place(content, label(`Набор «${set.title}» · ${treasury.setOwned(RELIC_SETS.indexOf(set))} из ${set.items.length}`, { size: 14, fill: UI.gold }), cx, 374, 0.5, 0.5);
  place(content, label(rarity.source, { size: 13, fill: UI.dim }), cx, 398, 0.5, 0.5);

  if (owned) {
    place(content, label('Уже в твоей коллекции', { size: 17, weight: '900', fill: UI.income }), cx, 448, 0.5, 0.5);
    return;
  }
  const price = treasury.price(i);
  content.addChild(button(20, 424, CONTENT_W - 40, 56, `Купить за ${price}`, UI.purple, async () => {
    const { economy } = ctx.game;
    if (economy.gems < price) {
      eventTracker.trackActionBlocked('no_rubies', { context: 'relic', cost: price, balance: economy.gems });
      panel.close();
      ctx.game.showRubyShop('relics', 'rubies');
      return;
    }
    if (!treasury.buy(i)) return;
    economy.spendGems(price);
    ctx.game._applyIncomeBuffs();
    eventBus.emit('REWARD_CLAIMED', { relic: i });
    eventTracker.track('rubies_spent', { item: relic.art, rubies: price });
    panel.toast(`Новая реликвия: ${relic.name}!`);
    panel.refresh();
    await save(panel, ctx);
  }, { size: 20, art: 'icon_ruby' }));
  place(content, label(`У тебя рубинов: ${UIUtils.formatNumber(ctx.game.economy.gems)}`, { size: 12, fill: UI.dim }), cx, 496, 0.5, 0.5);
}

export default TreasuryModal;
