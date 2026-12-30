/** Царский пропуск и колесо удачи. */
import { completeMissions } from '../game/missions.js';
import { Container, Graphics } from 'pixi.js';
import { Panel, label, button, card, row, icon, UI, CONTENT_W } from './kit.js';
import { PASS_TIERS, XP_PER_TIER, tierForXp, seasonDaysLeft } from '../config/season.js';
import { WHEEL, WHEEL_COST, WHEEL_PAID_LIMIT, spinWheel } from '../config/rewards.js';
import { OFFERS } from '../config/shopCatalog.js';
import { vault } from '../game/Vault.js';
import { applyReward, describeReward } from '../game/rewards.js';
import { purchaseWithFeedback, priceLabel } from './RubyShopModal.js';
import { UIUtils } from '../utils/UIUtils.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { storageService } from '../services/StorageService.js';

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
  if (ctx.page < 0) ctx.page = Math.floor(Math.min(reached, PASS_TIERS.length - 1) / PER_PAGE);

  const head = label(`Уровень ${reached} из ${PASS_TIERS.length} · осталось дней: ${seasonDaysLeft(pass.until)}`, { size: 13 });
  content.addChild(head);

  const bar = new Graphics();
  const inTier = reached >= PASS_TIERS.length ? 1 : (pass.xp % XP_PER_TIER) / XP_PER_TIER;
  bar.roundRect(0, 22, CONTENT_W, 14, 7).fill({ color: 0x000000, alpha: 0.4 });
  if (inTier > 0) bar.roundRect(0, 22, Math.max(14, CONTENT_W * inTier), 14, 7).fill(0xffc13b);
  content.addChild(bar);
  const hint = label(
    reached >= PASS_TIERS.length ? 'Пропуск пройден!' : `Ещё ${XP_PER_TIER - (pass.xp % XP_PER_TIER)} ${UIUtils.plural(XP_PER_TIER - (pass.xp % XP_PER_TIER), 'слияние', 'слияния', 'слияний')} до следующего уровня`,
    { size: 11, fill: UI.dim }
  );
  hint.position.set(0, 42);
  content.addChild(hint);

  const legend = label('Соединяй котиков и забирай награды. Синие бесплатно, ♛ с пропуском.', { size: 11, wrap: CONTENT_W });
  legend.position.set(0, 58);
  content.addChild(legend);

  let y = 62 + legend.height + 6;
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
    y += 76;
  }

  const first = ctx.page * PER_PAGE;
  PASS_TIERS.slice(first, first + PER_PAGE).forEach((tier) => {
    const box = new Container();
    box.position.set(0, y);
    box.addChild(card(CONTENT_W, 54, { highlight: tier.tier <= reached }));
    const num = label(String(tier.tier), { size: 18, fill: tier.tier <= reached ? UI.gold : UI.dim });
    num.anchor.set(0.5);
    num.position.set(24, 27);
    box.addChild(num);

    const cell = (x, reward, paid) => {
      if (!reward) return;
      const claimed = (paid ? pass.paid : pass.free).includes(tier.tier);
      const open = tier.tier <= reached && (!paid || pass.premium) && !claimed;
      const text = claimed ? '✓' : `${paid ? '♛ ' : ''}${describeReward(reward, ips)}`;
      box.addChild(button(x, 9, 152, 36, text, paid ? UI.purple : UI.blue, async () => {
        const got = vault.claimTier(tier.tier, paid);
        if (!got) return;
        eventTracker.track('pass_tier_claimed', { tier: tier.tier, paid });
        await give(panel, ctx, got);
        panel.refresh();
      }, { disabled: !open, size: 12 }));
    };
    cell(48, tier.free, false);
    cell(208, tier.paid, true);
    content.addChild(box);
    y += 60;
  });

  const pages = Math.ceil(PASS_TIERS.length / PER_PAGE);
  const turn = (step) => {
    ctx.page = (ctx.page + step + pages) % pages;
    panel.refresh();
  };
  content.addChild(button(0, y + 4, 90, 34, '‹ Назад', UI.grey, () => turn(-1), { size: 13 }));
  content.addChild(button(CONTENT_W - 90, y + 4, 90, 34, 'Дальше ›', UI.grey, () => turn(1), { size: 13 }));
  const where = label(`${first + 1}–${first + PER_PAGE}`, { size: 13, fill: UI.dim });
  where.anchor.set(0.5);
  where.position.set(CONTENT_W / 2, y + 21);
  content.addChild(where);
}

function drawWheel(radius) {
  const disc = new Container();
  const g = new Graphics();
  g.circle(0, 0, radius + 10).fill(0xd99a2b);
  g.circle(0, 0, radius + 4).fill(0x2a1d55);
  disc.addChild(g);

  // Секторы равные для глаза; настоящие шансы написаны под колесом.
  const step = (Math.PI * 2) / WHEEL.length;
  WHEEL.forEach((segment, i) => {
    const from = -Math.PI / 2 + i * step - step / 2;
    const slice = new Graphics();
    slice.moveTo(0, 0).arc(0, 0, radius, from, from + step).closePath()
      .fill(segment.color).stroke({ color: 0xffffff, width: 2, alpha: 0.7 });
    disc.addChild(slice);
    const text = label(segment.label.replace(' дохода', '\nдохода').replace(' на ', '\nна '), { size: 12, align: 'center' });
    text.anchor.set(0.5);
    const mid = from + step / 2;
    text.position.set(Math.cos(mid) * radius * 0.65, Math.sin(mid) * radius * 0.65);
    // Нижние подписи разворачиваем, чтобы не читались вверх ногами.
    text.rotation = Math.sin(mid) > 0.3 ? mid - Math.PI / 2 : mid + Math.PI / 2;
    disc.addChild(text);
  });
  return disc;
}

function renderWheel(content, panel, ctx) {
  const state = vault.wheelState();
  const radius = 118;
  const cx = CONTENT_W / 2;

  const disc = drawWheel(radius);
  disc.position.set(cx, radius + 18);
  disc.rotation = ctx.angle;
  content.addChild(disc);

  const pointer = new Graphics();
  pointer.poly([cx - 14, 0, cx + 14, 0, cx, 30]).fill(0xffd86b).stroke({ color: 0x5a3a00, width: 2 });
  content.addChild(pointer);

  const hub = icon('crown', 54);
  hub.position.set(cx, radius + 18);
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

  const y = radius * 2 + 46;
  content.addChild(button(0, y, CONTENT_W, 46, state.free ? 'Бесплатное — завтра' : 'Крутить бесплатно', UI.green, () => spin(false), {
    disabled: state.free, size: 16
  }));
  const left = WHEEL_PAID_LIMIT - state.paid;
  content.addChild(button(0, y + 56, CONTENT_W, 42, `Ещё раз за ${UIUtils.formatRubies(WHEEL_COST)} · осталось ${left}`, UI.pink, () => spin(true), {
    disabled: left <= 0, size: 14
  }));
  const odds = label(`Шансы: ${WHEEL.map((s) => `${s.label} ${s.weight}%`).join(', ')}.`, {
    size: 10, fill: UI.dim, wrap: CONTENT_W, align: 'center', weight: '600'
  });
  odds.anchor.set(0.5, 0);
  odds.position.set(cx, y + 108);
  content.addChild(odds);
}

export default EventsModal;
