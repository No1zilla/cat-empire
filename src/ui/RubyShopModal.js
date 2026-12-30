/** Лавка империи: наборы, постоянные улучшения, паки рубинов и траты рубинов. */
import { Panel, row, label, UI, CONTENT_W } from './kit.js';
import { RUBY_PACKS, OFFERS, votesWord } from '../config/shopCatalog.js';
import { RUBY_SINKS } from '../config/rewards.js';
import { UIUtils } from '../utils/UIUtils.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { empireMeta } from '../game/EmpireMeta.js';
import { vault, PIGGY_CAP } from '../game/Vault.js';
import { buyProduct, productState, PURCHASE_MESSAGES } from '../game/purchase.js';
import { describeReward, applyReward } from '../game/rewards.js';
import { storageService } from '../services/StorageService.js';
import { getPlatform } from '../platform/index.js';

export const SHOP_ROW_H = 66;
export const SHOP_ROW_GAP = 8;

export const SHOP_TABS = [
  { id: 'sets', label: 'Наборы' },
  { id: 'big', label: 'Крупные' },
  { id: 'forever', label: 'Навсегда' },
  { id: 'rubies', label: 'Рубины' },
  { id: 'spend', label: 'За рубины' }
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
    try { eventTracker.trackShopOpened(source); } catch (e) {}
  }
}

function renderShop(content, tab, panel, ctx) {
  if (!ctx.economy) return;
  let y = 0;
  const add = (node) => {
    node.position.set(0, y);
    content.addChild(node);
    y += SHOP_ROW_H + SHOP_ROW_GAP;
  };

  const offer = (product, { highlight = false, subtitle } = {}) => {
    const state = productState(product);
    add(row({
      art: product.icon,
      title: product.title,
      subtitle: subtitle || product.hint,
      highlight,
      h: SHOP_ROW_H,
      action: {
        label: state === 'owned' ? 'Есть' : priceLabel(product),
        disabled: state !== 'ready',
        onTap: () => purchaseWithFeedback(panel, product.id, ctx.economy, ctx.changed)
      }
    }));
  };

  if (tab === 'sets') {
    const hoursLeft = 24 - new Date().getHours();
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
    [OFFERS.feast, OFFERS.pharaoh, OFFERS.whole].forEach((p) => offer(p, { highlight: p === OFFERS.pharaoh }));
    return;
  }

  if (tab === 'forever') {
    [OFFERS.throne, OFFERS.helper, OFFERS.night, OFFERS.noads, OFFERS.deck].forEach((p) => offer(p, { highlight: p === OFFERS.throne }));
    const note = label('Покупается один раз и остаётся даже после сброса прогресса.', {
      size: 12, fill: UI.dim, wrap: CONTENT_W - 20, align: 'center'
    });
    note.anchor.set(0.5, 0);
    note.position.set(CONTENT_W / 2, y + 8);
    content.addChild(note);
    return;
  }

  if (tab === 'rubies') {
    RUBY_PACKS.forEach((pack) => {
      add(row({
        art: pack.icon,
        title: `${pack.title} · ${UIUtils.formatRubies(pack.rubies)}`,
        subtitle: pack.hint,
        highlight: pack.id === 'gems_pack_450',
        h: SHOP_ROW_H,
        action: {
          label: priceLabel(pack),
          onTap: () => purchaseWithFeedback(panel, pack.id, ctx.economy, ctx.changed)
        }
      }));
    });
    return;
  }

  RUBY_SINKS.forEach((sink) => {
    const needsSlot = sink.reward.cat && ctx.game && ctx.game.grid.getFreeSlotIndex() < 0;
    add(row({
      art: sink.icon,
      title: sink.title,
      subtitle: sink.reward.coinsMin
        ? `${describeReward(sink.reward, ctx.economy.incomePerSecond)} · ${sink.hint}`
        : needsSlot ? 'нет места на поле' : sink.hint,
      h: SHOP_ROW_H,
      action: {
        label: UIUtils.formatRubies(sink.cost),
        color: UI.pink,
        disabled: needsSlot,
        onTap: () => spendRubies(panel, sink, ctx)
      }
    }));
  });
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
