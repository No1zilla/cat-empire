/** Царский пропуск и колесо удачи. */
import { completeMissions } from '../game/missions.js';
import { Container, Graphics } from 'pixi.js';
import { Panel, label, button, card, row, icon, progressBar, UI, CONTENT_W } from './kit.js';
import UIIcons from '../utils/UIIcons.js';
import { PASS_TIERS, XP_PER_TIER, tierForXp, seasonDaysLeft } from '../config/season.js';
import { WHEEL, WHEEL_COST, WHEEL_PAID_LIMIT, spinWheel } from '../config/rewards.js';
import { OFFERS } from '../config/shopCatalog.js';
import { vault } from '../game/Vault.js';
import { applyReward, describeReward } from '../game/rewards.js';
import { purchaseWithFeedback, priceLabel } from './RubyShopModal.js';
import { UIUtils } from '../utils/UIUtils.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { storageService } from '../services/StorageService.js';
import { eventBus } from '../utils/EventBus.js';

const PER_PAGE = 5;

export class EventsModal extends Panel {
  constructor(app, game, tab = 'pass', onClose) {
    const ctx = { game, page: -1, spinning: false, angle: 0 };
    super(app, {
      title: 'СОБЫТИЯ',
      tabs: [{ id: 'pass', label: 'Царский пропуск' }, { id: 'wheel', label: 'Колесо удачи' }],
      tab,
      onClose,
      render: (content, tabId, panel) => {
        if (!ctx.game) return;
        if (tabId === 'wheel') renderWheel(content, panel, ctx);
        else renderPass(content, panel, ctx);
      }
    });
    this.ctx = ctx;
  }
}

async function give(panel, ctx, reward) {
  const { game } = ctx;
  const got = applyReward(reward, {
    economy: game.economy,
    maxCatLevel: game.maxCatLevel,
    spawnCat: (level) => game._spawnRewardCat(level),
    onBuffs: () => game._applyIncomeBuffs()
  });
  try {
    await storageService.persistCurrency({ gems: game.economy.gems, coins: game.economy.coins });
    await vault.push();
  } catch (e) {}
  panel.toast(`Получено: ${got}`);
  game._saveToLocalStorage();
}

function renderPass(content, panel, ctx) {
  const pass = vault.season();
  const reached = tierForXp(pass.xp);
  const ips = ctx.game.economy.incomePerSecond;
  if (ctx.page < 0) {
    // Открываем там, где есть что забрать; забирать нечего — там, где игрок сейчас.
    const waiting = PASS_TIERS.findIndex((t) => t.tier <= reached
      && ((t.free && !pass.free.includes(t.tier)) || (pass.premium && t.paid && !pass.paid.includes(t.tier))));
    ctx.page = Math.floor((waiting >= 0 ? waiting : Math.min(reached, PASS_TIERS.length - 1)) / PER_PAGE);
  }

  const head = label(`Уровень ${reached} из ${PASS_TIERS.length} · осталось дней: ${seasonDaysLeft(pass.until)}`, { size: 13 });
  content.addChild(head);

  const inTier = reached >= PASS_TIERS.length ? 1 : (pass.xp % XP_PER_TIER) / XP_PER_TIER;
  const bar = progressBar(CONTENT_W, 20, inTier, 0xff9f2e);
  bar.position.set(0, 22);
  content.addChild(bar);
  const hint = label(
    reached >= PASS_TIERS.length ? 'Пропуск пройден!' : `Ещё ${XP_PER_TIER - (pass.xp % XP_PER_TIER)} ${UIUtils.plural(XP_PER_TIER - (pass.xp % XP_PER_TIER), 'слияние', 'слияния', 'слияний')} до следующего уровня`,
    { size: 12, fill: UI.dim }
  );
  hint.position.set(0, 45);
  content.addChild(hint);

  let y = 66;
  if (!pass.premium) {
    const buy = row({
      art: 'crown',
      title: OFFERS.pass.title,
      subtitle: '240 рубинов, ускорения и коты',
      highlight: true,
      action: {
        label: priceLabel(OFFERS.pass),
        onTap: () => purchaseWithFeedback(panel, OFFERS.pass.id, ctx.game.economy, () => {})
      }
    });
    buy.position.set(0, y);
    content.addChild(buy);
    y += 74;
  }

  const columns = [['Бесплатно', 122, UI.dim], [pass.premium ? 'Твой пропуск' : 'С пропуском', 280, UI.gold]];
  columns.forEach(([text, x, fill]) => {
    const head = label(text, { size: 13, fill, weight: '900' });
    head.anchor.set(0.5, 0);
    head.position.set(x, y);
    content.addChild(head);
  });
  y += 20;

  const first = ctx.page * PER_PAGE;
  const step = Math.min(72, (panel.contentH - y - 42) / PER_PAGE);
  const mid = (step - 7) / 2;
  PASS_TIERS.slice(first, first + PER_PAGE).forEach((tier) => {
    const box = new Container();
    box.position.set(0, y);
    box.addChild(card(CONTENT_W, step - 7, { highlight: tier.tier <= reached }));
    const num = label(String(tier.tier), { size: 20, weight: '900', fill: tier.tier <= reached ? UI.gold : UI.dim });
    num.anchor.set(0.5);
    num.position.set(24, mid);
    box.addChild(num);

    const cell = (x, reward, paid) => {
      if (!reward) return;
      const claimed = (paid ? pass.paid : pass.free).includes(tier.tier);
      const open = tier.tier <= reached && (!paid || pass.premium) && !claimed;
      if (open) {
        box.addChild(button(x, mid - 21, 152, 42, 'Забрать', paid ? UI.purple : UI.green, async () => {
          const got = vault.claimTier(tier.tier, paid);
          if (!got) return;
          eventTracker.track('pass_tier_claimed', { tier: tier.tier, paid });
          await give(panel, ctx, got);
          panel.refresh();
        }, { size: 15 }));
        return;
      }
      // Закрытая награда — картинка и подпись, а не серая кнопка: видно, ради чего играть.
      const pic = icon(rewardArt(reward), 36);
      pic.position.set(x + 20, mid);
      const what = label(describeReward(reward, ips), { size: 13, fit: 88, fill: claimed ? UI.dim : UI.text });
      what.anchor.set(0, 0.5);
      what.position.set(x + 42, mid);
      box.addChild(pic, what);
      if (claimed) {
        pic.alpha = 0.45;
        const tick = UIIcons.check(24, 0x2fbf6b);
        tick.position.set(x + 8, mid - 12);
        box.addChild(tick);
      } else if (paid && !pass.premium) {
        const lock = icon('lock', 22);
        lock.position.set(x + 141, mid);
        box.addChild(lock);
      }
    };
    const split = new Graphics();
    split.roundRect(202, mid - 18, 2, 36, 1).fill({ color: 0xc99a5c, alpha: 0.6 });
    box.addChild(split);
    cell(46, tier.free, false);
    cell(206, tier.paid, true);
    content.addChild(box);
    y += step;
  });

  const pages = Math.ceil(PASS_TIERS.length / PER_PAGE);
  const turn = (step) => {
    ctx.page = (ctx.page + step + pages) % pages;
    panel.refresh();
  };
  content.addChild(button(0, y + 2, 100, 36, 'Назад', UI.grey, () => turn(-1), { size: 13 }));
  content.addChild(button(CONTENT_W - 100, y + 2, 100, 36, 'Дальше', UI.grey, () => turn(1), { size: 13 }));
  const where = label(`${first + 1}–${first + PER_PAGE} из ${PASS_TIERS.length}`, { size: 14, fill: UI.dim });
  where.anchor.set(0.5);
  where.position.set(CONTENT_W / 2, y + 20);
  content.addChild(where);
}

/** Картинка награды на колесе и в пропуске. */
function rewardArt(reward) {
  if (reward.coinsMin) return 'coin';
  if (reward.rubies) return 'ruby';
  if (reward.boosterMin) return 'bolt';
  return reward.cat ? 'basket' : 'gift';
}

function drawWheel(radius) {
  const disc = new Container();
  const g = new Graphics();
  g.circle(0, 5, radius + 16).fill({ color: 0x000000, alpha: 0.25 });
  g.circle(0, 0, radius + 16).fill(0x7a3d14);
  g.circle(0, 0, radius + 14).fill(0xf0b843);
  g.circle(0, 0, radius + 3).fill(0xa35f24);
  disc.addChild(g);

  // Секторы равные для глаза; настоящие шансы написаны под колесом.
  const step = (Math.PI * 2) / WHEEL.length;
  WHEEL.forEach((segment, i) => {
    const from = -Math.PI / 2 + i * step - step / 2;
    const slice = new Graphics();
    slice.moveTo(0, 0).arc(0, 0, radius, from, from + step).closePath()
      .fill(segment.color).stroke({ color: 0xfff3c9, width: 2.5 });
    disc.addChild(slice);
    // Картинка у обода, под ней короткая подпись — всё лицом к центру, как у настоящего колеса.
    const mid = from + step / 2;
    const place = (node, at) => {
      node.position.set(Math.cos(mid) * radius * at, Math.sin(mid) * radius * at);
      node.rotation = mid + Math.PI / 2;
      disc.addChild(node);
    };
    place(icon(rewardArt(segment.reward), radius * 0.3), 0.76);
    const text = label(segment.short, { size: 15, weight: '900', fill: UI.white, outline: 0x4a2010, align: 'center' });
    text.anchor.set(0.5);
    place(text, 0.5);
  });
  for (let i = 0; i < 14; i++) {
    const a = (Math.PI / 7) * i + Math.PI / 14;
    const bulb = new Graphics();
    bulb.circle(Math.cos(a) * (radius + 8.5), Math.sin(a) * (radius + 8.5), 4).fill(i % 2 ? 0xffffff : 0xffe27a);
    disc.addChild(bulb);
  }
  return disc;
}

function renderWheel(content, panel, ctx) {
  const state = vault.wheelState();
  const radius = Math.min(156, (panel.contentH - 214) / 2);
  const cx = CONTENT_W / 2;

  const disc = drawWheel(radius);
  disc.position.set(cx, radius + 24);
  disc.rotation = ctx.angle;
  content.addChild(disc);

  const pointer = new Graphics();
  pointer.poly([cx - 17, 0, cx + 17, 0, cx, 38]).fill(0xff5a7d).stroke({ color: 0xffffff, width: 3, join: 'round' });
  content.addChild(pointer);

  const plate = new Graphics();
  plate.circle(cx, radius + 24, 36).fill(0x7a3d14);
  plate.circle(cx, radius + 24, 33).fill(0xf6c451);
  content.addChild(plate);
  const hub = icon('crown', 54);
  hub.position.set(cx, radius + 24);
  content.addChild(hub);

  const spin = (paid) => {
    if (ctx.spinning) return;
    const { economy } = ctx.game;
    if (paid) {
      if (economy.gems < WHEEL_COST) {
        panel.toast('Не хватает рубинов');
        return;
      }
      economy.spendGems(WHEEL_COST);
    }
    ctx.spinning = true;
    vault.useWheel(paid);
    const index = spinWheel();
    completeMissions('wheel');
    eventBus.emit('WHEEL_SPIN');
    const step = (Math.PI * 2) / WHEEL.length;
    const from = ctx.angle % (Math.PI * 2);
    const target = Math.PI * 2 * 5 - index * step;
    const started = Date.now();
    eventTracker.track('wheel_spin', { paid, segment: index });

    const frame = () => {
      const p = Math.min(1, (Date.now() - started) / 2600);
      ctx.angle = from + (target - from) * (1 - Math.pow(1 - p, 3));
      if (!disc.destroyed) disc.rotation = ctx.angle;
      if (p < 1) {
        requestAnimationFrame(frame);
        return;
      }
      ctx.spinning = false;
      // Награду отдаём, даже если окно закрыли посреди вращения.
      give(panel, ctx, WHEEL[index].reward).then(() => panel.refresh());
    };
    requestAnimationFrame(frame);
  };

  const y = radius * 2 + 50;
  content.addChild(button(0, y, CONTENT_W, 56, state.free ? 'Бесплатно — завтра' : 'Крутить бесплатно', UI.green, () => spin(false), {
    disabled: state.free, size: 20
  }));
  const left = WHEEL_PAID_LIMIT - state.paid;
  content.addChild(button(0, y + 66, CONTENT_W, 46, `${WHEEL_COST} · ещё раз (осталось ${left})`, UI.purple, () => spin(true), {
    disabled: left <= 0, size: 16, art: 'icon_ruby'
  }));
  const odds = label(`Шансы: ${WHEEL.map((s) => `${s.label} ${s.weight}%`).join(', ')}.`, {
    size: 11, fill: UI.dim, wrap: CONTENT_W, align: 'center', weight: '700'
  });
  odds.anchor.set(0.5, 0);
  odds.position.set(cx, y + 120);
  content.addChild(odds);
}

export default EventsModal;
