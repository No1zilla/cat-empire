/** Лавка империи: наборы, постоянные улучшения, паки рубинов и траты рубинов. */
import { Container } from 'pixi.js';
import { Panel, row, label, button, card, centered, icon, rays, UI, CONTENT_W } from './kit.js';
import { loadArt, SHOP_ART } from '../utils/art.js';
import { RUBY_PACKS, OFFERS, SUBSCRIPTION, votesWord } from '../config/shopCatalog.js';
import { RUBY_SINKS } from '../config/rewards.js';
import { UIUtils } from '../utils/UIUtils.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { empireMeta } from '../game/EmpireMeta.js';
import { vault, PIGGY_CAP } from '../game/Vault.js';
import { buyProduct, productState, PURCHASE_MESSAGES } from '../game/purchase.js';
import { describeReward, applyReward } from '../game/rewards.js';
import { storageService } from '../services/StorageService.js';
import { getPlatform } from '../platform/index.js';
import {
  refreshSubscription, claimSubscriptionRubies, changeSubscription, SUBSCRIPTION_MESSAGES
} from '../game/subscription.js';

export const SHOP_ROW_H = 84;
export const SHOP_ROW_GAP = 7;
export const SUB_CARD_H = 114;

export const SHOP_TABS = [
  { id: 'sets', label: 'Наборы' },
  { id: 'big', label: 'Крупные' },
  { id: 'forever', label: 'Навсегда' },
  { id: 'rubies', label: 'Рубины' },
  { id: 'spend', label: 'Обмен' }
];

/** Цена в валюте той площадки, где открыта игра. */
export function priceLabel(product, platformId = getPlatform().id) {
  return platformId === 'telegram' ? `${product.stars} ★` : `${product.votes} ${votesWord(product.votes)}`;
}

/** Купить и сказать игроку, чем кончилось. */
export async function purchaseWithFeedback(panel, id, economy, onGranted) {
  if (panel._busy) return null;
  panel._busy = true;
  try {
    const result = await buyProduct(id, { economy });
    const message = result.status === 'ok'
      ? `Готово: ${result.product.title}`
      : PURCHASE_MESSAGES[result.status] || PURCHASE_MESSAGES.failed;
    panel.toast(message);
    if (result.status === 'ok') onGranted(result.product);
    return result;
  } finally {
    panel._busy = false;
    panel.refresh();
  }
}

export class RubyShopModal extends Panel {
  constructor(app, economy, onClose, source = 'unknown', game = null, tab) {
    const context = {};
    super(app, {
      title: 'ЛАВКА ИМПЕРИИ',
      tabs: SHOP_TABS,
      tab: tab || (source === 'hud' || source === 'auto_merge_no_rubies' ? 'rubies' : 'sets'),
      onClose,
      render: (content, tabId, panel) => renderShop(content, tabId, panel, context)
    });
    context.economy = economy;
    context.game = game;
    context.changed = onClose || (() => {});
    this.refresh();
    this._syncSubscription(game);
    loadArt(SHOP_ART); // остальные вкладки: картинки подставятся сами
    try { eventTracker.trackShopOpened(source); } catch (e) {}
  }

  /** Отменить могли из настроек VK. Окно перерисовываем, только если есть что менять. */
  _syncSubscription(game) {
    const shown = () => {
      const { id, pendingCancel, next } = vault.data.sub;
      return `${vault.subActive()}|${id}|${pendingCancel}|${next}`;
    };
    const before = shown();
    refreshSubscription().then(() => {
      if (shown() !== before && !this.destroyed) this.refresh();
      if (game) game._grantSubscriptionRubies();
    });
  }
}

const dayMonth = (ms) => {
  const d = new Date(ms);
  return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}`;
};

async function changeWithFeedback(panel, action, ctx) {
  if (panel._busy) return;
  panel._busy = true;
  try {
    const result = await changeSubscription(action);
    const rubies = action === 'create' && result === 'ok' ? claimSubscriptionRubies(ctx.economy) : 0;
    panel.toast(rubies
      ? `Подписка включена: +${UIUtils.formatRubies(rubies)}!`
      : SUBSCRIPTION_MESSAGES[action][result]);
    ctx.changed();
  } finally {
    panel._busy = false;
    panel.refresh();
  }
}

/** Бархатная карточка с короной: видна первой и не похожа на разовый товар. */
function subscriptionCard(panel, ctx) {
  const box = new Container();
  box.addChild(card(CONTENT_W, SUB_CARD_H, { dark: true, highlight: true }));
  const shine = rays(46, 0xffd86b, 0.35);
  shine.position.set(50, 56);
  const pic = icon(SUBSCRIPTION.icon, 86);
  pic.position.set(50, 56);
  box.addChild(shine, pic);

  const x = 100;
  const line = (text, y, options) => {
    const node = label(text, { fit: CONTENT_W - x - 10, ...options });
    node.position.set(x, y);
    box.addChild(node);
  };
  line(SUBSCRIPTION.title, 8, { size: 19, weight: '900', fill: '#fff3c9', outline: 0x3d1a70 });
  line(`+${UIUtils.formatRubies(SUBSCRIPTION.rubiesPerDay)} каждый день`, 35, { size: 13, weight: '900', fill: UI.sun });
  line('«Соединить» даром · без рекламы', 53, { size: 13, fill: UI.white });

  const { pendingCancel, next } = vault.data.sub;
  let status = `на ${SUBSCRIPTION.days} дней,\nпродлевается сама`;
  let fill = '#d9c8ff';
  let action = 'create';
  let caption = priceLabel(SUBSCRIPTION);
  let color = UI.green;
  if (vault.subActive() && pendingCancel) {
    status = `Отменена,\nдействует до ${dayMonth(next)}`;
    fill = UI.sun;
    action = 'resume';
    caption = 'Возобновить';
  } else if (vault.subActive()) {
    // Продления VK не присылает: прошедшую дату списания не показываем.
    status = next > Date.now() ? `Активна,\nсписание ${dayMonth(next)}` : 'Активна,\nпродлевается сама';
    fill = '#8dffb0';
    action = 'cancel';
    caption = 'Отменить';
    color = 0x8d7cb8;
  }
  line(status, 77, { size: 11, fill, fit: 122 });
  box.addChild(button(CONTENT_W - 134, SUB_CARD_H - 41, 124, 34, caption, color, () => changeWithFeedback(panel, action, ctx), { size: 15 }));
  return box;
}

function renderShop(content, tab, panel, ctx) {
  if (!ctx.economy) return;
  let y = 0;
  let rowH = SHOP_ROW_H;
  const add = (node, h = rowH) => {
    node.position.set(0, y);
    content.addChild(node);
    y += h + SHOP_ROW_GAP;
  };

  const offer = (product, { highlight = false, subtitle } = {}) => {
    const state = productState(product);
    add(row({
      art: product.icon,
      title: product.title,
      subtitle: subtitle || product.hint,
      highlight,
      h: rowH,
      action: {
        label: state === 'owned' ? 'Есть' : priceLabel(product),
        disabled: state !== 'ready',
        onTap: () => purchaseWithFeedback(panel, product.id, ctx.economy, ctx.changed)
      }
    }));
  };

  if (tab === 'sets') {
    const hoursLeft = 24 - new Date().getHours();
    if (getPlatform().capabilities.subscriptions) {
      add(subscriptionCard(panel, ctx), SUB_CARD_H);
      // Строки под карточкой ужимаются, чтобы вкладка влезала без прокрутки.
      const count = empireMeta.starterOpen ? 6 : 5;
      rowH = Math.min(SHOP_ROW_H, Math.floor((panel.contentH - y + SHOP_ROW_GAP) / count) - SHOP_ROW_GAP);
    }
    offer(OFFERS.daily, { highlight: !vault.dailyBought(), subtitle: `${OFFERS.daily.hint} · ещё ${hoursLeft} ч` });
    if (empireMeta.starterOpen) offer(OFFERS.starter, { highlight: true });
    offer(OFFERS.rescue);
    offer(OFFERS.pass, { highlight: !empireMeta.starterOpen });
    offer(OFFERS.edict);
    offer(OFFERS.piggy, {
      highlight: vault.piggyFull,
      subtitle: vault.piggyFull
        ? 'Полна! 150 рубинов твои'
        : `${vault.piggy}/${PIGGY_CAP} · растёт за слияния`
    });
    return;
  }

  if (tab === 'big') {
    const h = (panel.contentH - SHOP_ROW_GAP * 2) / 3;
    [OFFERS.feast, OFFERS.pharaoh, OFFERS.whole].forEach((p, i) => {
      const tile = bigDeal(p, h, i === 1, () => purchaseWithFeedback(panel, p.id, ctx.economy, ctx.changed));
      tile.position.set(0, i * (h + SHOP_ROW_GAP));
      content.addChild(tile);
    });
    return;
  }

  if (tab === 'forever') {
    [OFFERS.throne, OFFERS.helper, OFFERS.night, OFFERS.noads, OFFERS.deck].forEach((p) => offer(p, { highlight: p === OFFERS.throne }));
    centered(content, label('Покупается один раз и остаётся с тобой навсегда, даже если начать игру заново.', {
      size: 13, fill: UI.dim, wrap: CONTENT_W - 20, align: 'center'
    }), y + 10);
    return;
  }

  if (tab === 'rubies') {
    // Витрина: три малых мешка сверху, два больших снизу.
    const topH = (panel.contentH - SHOP_ROW_GAP) * 0.45;
    const lowH = panel.contentH - SHOP_ROW_GAP - topH;
    RUBY_PACKS.forEach((pack, i) => {
      const small = i < 3;
      const cols = small ? 3 : 2;
      const w = (CONTENT_W - SHOP_ROW_GAP * (cols - 1)) / cols;
      const tile = rubyTile(pack, w, small ? topH : lowH, () => purchaseWithFeedback(panel, pack.id, ctx.economy, ctx.changed));
      tile.position.set((small ? i : i - 3) * (w + SHOP_ROW_GAP), small ? 0 : topH + SHOP_ROW_GAP);
      content.addChild(tile);
    });
    return;
  }

  const h = Math.min(100, (panel.contentH + SHOP_ROW_GAP) / RUBY_SINKS.length - SHOP_ROW_GAP);
  RUBY_SINKS.forEach((sink, i) => {
    const needsSlot = sink.reward.cat && ctx.game && ctx.game.grid.getFreeSlotIndex() < 0;
    const line = row({
      art: sink.icon,
      title: sink.title,
      subtitle: sink.reward.coinsMin
        ? `${describeReward(sink.reward, ctx.economy.incomePerSecond)} · ${sink.hint}`
        : needsSlot ? 'нет места на поле' : sink.hint,
      h,
      action: {
        label: String(sink.cost),
        art: 'icon_ruby',
        color: UI.purple,
        disabled: needsSlot,
        onTap: () => spendRubies(panel, sink, ctx)
      }
    });
    line.position.set(0, i * (h + SHOP_ROW_GAP));
    content.addChild(line);
  });
}

/** Пакет рубинов на витрине: выгода, картинка, сколько рубинов, цена. */
function rubyTile(pack, w, h, onTap) {
  const box = new Container();
  const best = pack.id === 'gems_pack_450';
  box.addChild(card(w, h, { highlight: best }));
  const mid = (node, y) => {
    node.anchor.set(0.5);
    node.position.set(w / 2, y);
    box.addChild(node);
  };
  mid(label(pack.title, { size: 15, fill: UI.dim, fit: w - 12 }), 17);

  const picSize = Math.min(w - 10, h - 128);
  const picY = 30 + picSize / 2;
  if (best) {
    const shine = rays(picSize * 0.52);
    shine.position.set(w / 2, picY);
    box.addChild(shine);
  }
  const pic = icon(pack.icon, picSize);
  pic.position.set(w / 2, picY);
  box.addChild(pic);

  const amount = label(String(pack.rubies), { size: w > 150 ? 32 : 26, weight: '900', fill: '#fff3c9', outline: 0x8c1236 });
  mid(amount, h - 82);
  mid(label(best ? 'Берут чаще · +80%' : pack.hint, { size: 12, fill: UI.gold, fit: w - 12 }), h - 58);
  box.addChild(button(7, h - 48, w - 14, 40, priceLabel(pack), UI.green, onTap, { size: 15 }));
  return box;
}

/** Крупный набор: большая картинка и состав списком. */
function bigDeal(product, h, best, onTap) {
  const box = new Container();
  box.addChild(card(CONTENT_W, h, { highlight: best }));
  const size = Math.min(h - 14, 148);
  const shine = rays(size * 0.5, 0xffb52e, 0.25);
  shine.position.set(size / 2 + 8, h / 2);
  const pic = icon(product.icon, size);
  pic.position.set(size / 2 + 8, h / 2);
  box.addChild(shine, pic);
  const x = size + 20;
  const title = label(product.title, { size: 19, weight: '900', fit: CONTENT_W - x - 10 });
  title.position.set(x, 12);
  const list = label(product.hint.split(' · ').join('\n'), { size: 15, fill: UI.gold });
  list.position.set(x, 38);
  box.addChild(title, list);
  box.addChild(button(x, h - 54, CONTENT_W - x - 12, 44, priceLabel(product), UI.green, onTap, { size: 17 }));
  return box;
}

async function spendRubies(panel, sink, ctx) {
  const { economy, game } = ctx;
  if (economy.gems < sink.cost) {
    eventTracker.trackActionBlocked('no_rubies', { context: sink.id, cost: sink.cost, balance: economy.gems });
    panel.toast('Не хватает рубинов');
    panel.tab = 'rubies';
    panel.refresh();
    return;
  }
  economy.spendGems(sink.cost);
  const got = applyReward(sink.reward, {
    economy,
    maxCatLevel: game ? game.maxCatLevel : 1,
    spawnCat: (level) => game && game._spawnRewardCat(level),
    onBuffs: () => game && game._applyIncomeBuffs()
  });
  eventTracker.track('rubies_spent', { item: sink.id, rubies: sink.cost });
  try {
    await storageService.persistCurrency({ gems: economy.gems, coins: economy.coins });
  } catch (e) {}
  panel.toast(`Получено: ${got}`);
  ctx.changed();
  panel.refresh();
}

export default RubyShopModal;
