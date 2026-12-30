/** Турнир недели, прайд и друзья. */
import { completeMissions } from '../game/missions.js';
import { Container, Graphics, Sprite } from 'pixi.js';
import { Panel, label, button, card, row, icon, catPic, rays, UI, CONTENT_W } from './kit.js';
import { socialApi } from '../api/social.js';
import { PRIDE_FIRST, PRIDE_SECOND, PRIDE_COLORS, GIFT_MINUTES, CHAT_PHRASES } from '../config/social.js';
import { OFFERS } from '../config/shopCatalog.js';
import { priceLabel, purchaseWithFeedback } from './RubyShopModal.js';
import { vault } from '../game/Vault.js';
import { coinsForMinutes } from '../game/rewards.js';
import { getCatTexture } from '../utils/catTextures.js';
import { getPlatform } from '../platform/index.js';
import { UIUtils } from '../utils/UIUtils.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { storageService } from '../services/StorageService.js';

const MEMBERS_PER_PAGE = 5;

export class SocialModal extends Panel {
  constructor(app, game, tab = 'cup', onClose) {
    const ctx = { game, data: null, loading: true, visit: null, chat: false, page: 0, draft: { first: 0, second: 0, emblem: 0 } };
    super(app, {
      title: 'ДВОР И ДРУЗЬЯ',
      tabs: [{ id: 'cup', label: 'Турнир' }, { id: 'pride', label: 'Прайд' }, { id: 'friends', label: 'Друзья' }],
      tab,
      onClose,
      render: (content, tabId, panel) => {
        if (ctx.game) render(content, tabId, panel, ctx);
      }
    });
    this.ctx = ctx;
    this.load();
  }

  async load() {
    const { ctx } = this;
    if (!ctx.game) return;
    const week = vault.weekScore();
    if (week.score > 0) await socialApi.score(week.id, week.score);
    ctx.data = await socialApi.state();
    if (ctx.data?.pride) completeMissions('pride');
    ctx.loading = false;
    this.refresh();
  }
}

function note(content, text, y = 20) {
  const node = label(text, { size: 14, fill: UI.dim, wrap: CONTENT_W - 30, align: 'center' });
  node.anchor.set(0.5, 0);
  node.position.set(CONTENT_W / 2, y);
  content.addChild(node);
  return node;
}

/** Пустой экран: котики и одна фраза вместо голого листа. */
function emptyState(content, text) {
  const shine = rays(130);
  shine.position.set(CONTENT_W / 2, 170);
  content.addChild(shine);
  [[2, -86, 184, 130], [3, 86, 184, 130], [1, 0, 172, 176]].forEach(([level, dx, y, size]) => {
    const cat = catPic(level, size);
    if (!cat) return;
    cat.position.set(CONTENT_W / 2 + dx, y);
    content.addChild(cat);
  });
  const words = note(content, text, 284);
  words.style.fill = UI.text;
  words.style.fontSize = 16;
}

/** Длинное имя обрезаем многоточием: сжатое до 7 пикселей не прочитать. */
function fitName(node, max) {
  let text = node.text;
  while (node.width > max && text.length > 3) {
    text = text.slice(0, -1);
    node.text = `${text.trim()}…`;
  }
}

function scoreLine(content, y, left, right, highlight) {
  const box = new Container();
  box.position.set(0, y);
  box.addChild(card(CONTENT_W, 34, { highlight }));
  const name = label(left, { size: 13 });
  fitName(name, 250);
  name.position.set(12, 8);
  box.addChild(name);
  const value = label(right, { size: 13, fill: UI.gold });
  value.anchor.set(1, 0);
  value.position.set(CONTENT_W - 12, 8);
  box.addChild(value);
  content.addChild(box);
}

/** Действие на сервере, затем свежие данные. */
async function act(panel, promise, success) {
  const res = await promise;
  if (!res) panel.toast('Нет связи с сервером');
  else if (!res.ok) panel.toast('Не получилось');
  else if (success) await success(res);
  await panel.load();
}

function render(content, tab, panel, ctx) {
  if (ctx.visit) {
    renderVisit(content, panel, ctx);
    return;
  }
  if (tab === 'friends') {
    renderFriends(content, panel, ctx);
    return;
  }
  if (ctx.loading) {
    emptyState(content, 'Зовём котов со всего двора…');
    return;
  }
  if (!ctx.data) {
    emptyState(content, 'Двор сейчас не отвечает. Твои слияния не пропадут: очки уйдут, когда связь вернётся.');
    content.addChild(button(90, 366, CONTENT_W - 180, 40, 'Повторить', UI.blue, () => {
      ctx.loading = true;
      panel.refresh();
      panel.load();
    }));
    return;
  }
  if (tab === 'pride' && ctx.chat && ctx.data.pride) renderChat(content, panel, ctx);
  else if (tab === 'pride') renderPride(content, panel, ctx);
  else renderCup(content, panel, ctx);
}

function renderCup(content, panel, ctx) {
  const { data, game } = ctx;
  const hours = Math.max(0, Math.round((data.endsAt - Date.now()) / 3600000));
  const left = hours >= 48 ? `${Math.floor(hours / 24)} дн.` : `${hours} ч`;
  const head = label(`Кто больше сольёт за неделю · осталось ${left}`, { size: 13 });
  content.addChild(head);
  const prizes = label('Призы: 1-е место 100 рубинов, 2–3: 60, 4–10: 30, 11–50: 10, остальным с 20 очками: 3.', {
    size: 11, fill: UI.dim, wrap: CONTENT_W, weight: '700'
  });
  prizes.position.set(0, 20);
  content.addChild(prizes);

  let y = 58;
  if (vault.hasCup(data.week)) {
    content.addChild(label('Билет турнира куплен: приз этой недели ×2', { size: 12, fill: UI.gold })).position.set(0, y);
    y += 22;
  } else {
    content.addChild(button(0, y, CONTENT_W, 36, `Приз этой недели ×2 · ${priceLabel(OFFERS.cup)}`, UI.pink,
      () => purchaseWithFeedback(panel, OFFERS.cup.id, game.economy, () => panel.refresh()), { size: 13 }));
    y += 44;
  }
  // Купил на той неделе — приз за неё приходит вдвое.
  const prize = data.lastWeek ? data.lastWeek.reward * (vault.hasCup(data.week - 1) ? 2 : 1) : 0;
  if (data.lastWeek) {
    const claim = row({
      art: 'trophy',
      title: `Прошлая неделя: ${data.lastWeek.rank}-е место`,
      subtitle: `Приз: ${UIUtils.formatRubies(prize)}`,
      highlight: true,
      action: {
        label: 'Забрать',
        onTap: () => act(panel, socialApi.claimReward(), async (res) => {
          const got = res.reward * (vault.hasCup(data.week - 1) ? 2 : 1);
          game.economy.addGems(got);
          await storageService.persistCurrency({ gems: game.economy.gems });
          panel.toast(`+${UIUtils.formatRubies(got)}`);
        })
      }
    });
    claim.position.set(0, y);
    content.addChild(claim);
    y += 76;
  }

  if (!data.top.length) note(content, 'Пока никого. Слей двух котов — и ты первый.', y + 10);
  data.top.slice(0, 7).forEach((p) => {
    scoreLine(content, y, `${p.rank}. ${p.me ? 'Ты' : p.name}`, UIUtils.formatNumber(p.score), p.me);
    y += 39;
  });
  const mine = data.me.rank
    ? `Твоё место: ${data.me.rank} · очков ${vault.weekScore().score}`
    : `Твои очки: ${vault.weekScore().score}`;
  const footer = label(mine, { size: 14, fill: UI.gold });
  footer.anchor.set(0.5, 0);
  footer.position.set(CONTENT_W / 2, y + 8);
  content.addChild(footer);
}

function emblem(color, size = 34) {
  const box = new Container();
  const g = new Graphics();
  g.circle(0, 0, size / 2).fill(PRIDE_COLORS[color % PRIDE_COLORS.length]).stroke({ color: 0xffffff, width: 2 });
  box.addChild(g);
  const paw = UIUtils.createCatPawIcon(size * 0.3);
  box.addChild(paw);
  return box;
}

function renderPride(content, panel, ctx) {
  if (ctx.data.pride) renderOwnPride(content, panel, ctx);
  else renderFindPride(content, panel, ctx);
}

function renderFindPride(content, panel, ctx) {
  const { draft, data } = ctx;
  content.addChild(label('Собери свой прайд или вступи в готовый', { size: 13 }));

  const picker = (y, words, key) => {
    const turn = (step) => {
      draft[key] = (draft[key] + step + words.length) % words.length;
      panel.refresh();
    };
    content.addChild(button(0, y, 40, 34, '‹', UI.grey, () => turn(-1)));
    content.addChild(button(CONTENT_W - 40, y, 40, 34, '›', UI.grey, () => turn(1)));
    const word = label(words[draft[key]], { size: 17, fill: UI.gold });
    word.anchor.set(0.5);
    word.position.set(CONTENT_W / 2, y + 17);
    content.addChild(word);
  };
  picker(24, PRIDE_FIRST, 'first');
  picker(64, PRIDE_SECOND, 'second');

  const badge = emblem(draft.emblem, 40);
  badge.position.set(24, 126);
  content.addChild(badge);
  content.addChild(button(52, 108, 100, 36, 'Цвет', UI.grey, () => {
    draft.emblem = (draft.emblem + 1) % PRIDE_COLORS.length;
    panel.refresh();
  }, { size: 13 }));
  content.addChild(button(162, 108, CONTENT_W - 162, 36, 'Основать прайд', UI.green, () => act(
    panel,
    socialApi.createPride(draft.first, draft.second, draft.emblem),
    () => eventTracker.track('pride_created', {})
  ), { size: 14 }));

  let y = 160;
  data.prides.slice(0, 5).forEach((p) => {
    const line = row({
      title: p.name,
      subtitle: `${p.members} из 30 · очки недели ${UIUtils.formatNumber(p.total)}`,
      h: 58,
      action: {
        label: p.members >= 30 ? 'Полон' : 'Вступить',
        disabled: p.members >= 30,
        onTap: () => act(panel, socialApi.joinPride(p.id), () => eventTracker.track('pride_joined', {}))
      }
    });
    line.position.set(0, y);
    content.addChild(line);
    y += 64;
  });
}

function renderOwnPride(content, panel, ctx) {
  const { pride, gifts } = ctx.data;
  const { game } = ctx;
  const badge = emblem(pride.emblem, 42);
  badge.position.set(21, 22);
  content.addChild(badge);
  const name = label(pride.name, { size: 17, fill: UI.gold });
  name.position.set(52, 4);
  content.addChild(name);
  const sub = label(`Место ${pride.rank || '—'} · очки недели ${UIUtils.formatNumber(pride.total)}`, { size: 12, fill: UI.dim });
  sub.position.set(52, 27);
  content.addChild(sub);

  content.addChild(button(CONTENT_W - 100, 4, 100, 34, 'Чат', UI.blue, () => {
    ctx.chat = true;
    panel.refresh();
  }, { size: 13 }));

  let y = giftsButton(content, panel, ctx, gifts, 52);

  const pages = Math.max(1, Math.ceil(pride.members.length / MEMBERS_PER_PAGE));
  ctx.page = Math.min(ctx.page, pages - 1);
  pride.members.slice(ctx.page * MEMBERS_PER_PAGE, (ctx.page + 1) * MEMBERS_PER_PAGE).forEach((m) => {
    const box = new Container();
    box.position.set(0, y);
    box.addChild(card(CONTENT_W, 54, { highlight: m.me }));
    const who = label(m.me ? 'Ты' : m.name, { size: 14 });
    fitName(who, 150);
    who.position.set(12, 8);
    box.addChild(who);
    const what = label(`ур. ${m.level} · очки ${m.score}`, { size: 11, fill: UI.dim });
    what.position.set(12, 30);
    box.addChild(what);
    if (!m.me) {
      box.addChild(button(174, 9, 92, 36, m.gifted ? 'Подарен' : 'Подарить', UI.pink, () => act(
        panel,
        socialApi.gift(m.id),
        () => { completeMissions('gift'); panel.toast('Подарок отправлен'); }
      ), { disabled: m.gifted, size: 12 }));
      box.addChild(button(272, 9, 86, 36, 'В гости', UI.blue, async () => {
        const res = await socialApi.empire(m.id);
        if (!res || !res.ok) {
          panel.toast('Не получилось зайти');
          return;
        }
        ctx.visit = res.empire;
        panel.refresh();
      }, { size: 12 }));
    }
    content.addChild(box);
    y += 60;
  });

  if (pages > 1) {
    content.addChild(button(0, y, 90, 32, '‹', UI.grey, () => { ctx.page = (ctx.page + pages - 1) % pages; panel.refresh(); }));
    content.addChild(button(CONTENT_W - 90, y, 90, 32, '›', UI.grey, () => { ctx.page = (ctx.page + 1) % pages; panel.refresh(); }));
  }
  content.addChild(button(104, y, CONTENT_W - 208, 32, 'Выйти из прайда', UI.grey, () => act(panel, socialApi.leavePride()), { size: 12 }));
}

function giftsButton(content, panel, ctx, gifts, y) {
  if (!gifts) return y;
  const { game } = ctx;
  const coins = coinsForMinutes(game.economy.incomePerSecond, GIFT_MINUTES) * gifts;
  content.addChild(button(0, y, CONTENT_W, 38, `Забрать подарки (${gifts}): +${UIUtils.formatNumber(coins)} монет`, UI.green, () => act(
    panel,
    socialApi.claimGifts(),
    async (res) => {
      game.economy.coins += coinsForMinutes(game.economy.incomePerSecond, GIFT_MINUTES) * res.count;
      game.economy.recalcAfterMerge();
      game._saveToLocalStorage();
    }
  ), { size: 14 }));
  return y + 46;
}

/** Только готовые фразы: свободный текст пришлось бы модерировать. */
function renderChat(content, panel, ctx) {
  const lines = ctx.data.pride.chat || [];
  if (!lines.length) note(content, 'Тихо. Скажи что-нибудь первым.', 20);
  lines.forEach((m, i) => scoreLine(content, i * 37, `${m.me ? 'Ты' : m.name}: ${CHAT_PHRASES[m.phrase] || ''}`, '', m.me));
  const top = 8 * 37 + 8;
  const w = (CONTENT_W - 6) / 2;
  CHAT_PHRASES.forEach((text, i) => {
    content.addChild(button((i % 2) * (w + 6), top + Math.floor(i / 2) * 40, w, 34, text, UI.grey,
      () => act(panel, socialApi.say(i)), { size: 11 }));
  });
  content.addChild(button(90, top + 168, CONTENT_W - 180, 34, 'К прайду', UI.blue, () => {
    ctx.chat = false;
    panel.refresh();
  }, { size: 13 }));
}

function renderVisit(content, panel, ctx) {
  const { visit } = ctx;
  const head = label(`В гостях: ${visit.name} · лучший кот ур. ${visit.level}`, { size: 14, fill: UI.gold });
  content.addChild(head);
  const cell = 70;
  const startX = (CONTENT_W - cell * 5) / 2;
  for (let i = 0; i < 25; i++) {
    const x = startX + (i % 5) * cell;
    const y = 30 + Math.floor(i / 5) * cell;
    const bg = card(cell - 6, cell - 6);
    bg.position.set(x, y);
    content.addChild(bg);
    const found = (visit.grid || []).find((c) => c.slotIndex === i);
    const texture = found && getCatTexture(found.catLevel);
    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5);
      sprite.width = sprite.height = cell - 10;
      sprite.position.set(x + (cell - 6) / 2, y + (cell - 6) / 2);
      content.addChild(sprite);
    }
  }
  content.addChild(button(80, 40 + cell * 5, CONTENT_W - 160, 40, 'Вернуться', UI.blue, () => {
    ctx.visit = null;
    panel.refresh();
  }));
}

function renderFriends(content, panel, ctx) {
  const platform = getPlatform();
  const { game } = ctx;
  const vk = platform.id === 'vk';
  let y = giftsButton(content, panel, ctx, ctx.data?.gifts || 0, 0);
  const h = Math.min(76, (panel.contentH - y) / 7 - 6);
  const add = (art, title, subtitle, action, onTap, disabled = false) => {
    const line = row({ art, title, subtitle, h, action: { label: action, color: UI.blue, onTap, disabled } });
    line.position.set(0, y);
    content.addChild(line);
    y += h + 6;
  };

  if (vk) {
    add('gift', 'Подарить друзьям', 'до 10 подарков в день', 'Выбрать', async () => {
      const picked = await platform.pickFriends();
      if (!picked.success) return panel.toast('Доступно внутри VK');
      if (!picked.ids.length) return;
      const res = await socialApi.friendGift(picked.ids);
      if (!res) panel.toast('Нет связи с сервером');
      else panel.toast(res.ok ? `Подарков отправлено: ${res.count}` : 'Сегодня уже дарил');
      if (res?.ok) {
        completeMissions('gift');
        eventTracker.track('friend_gift_sent', { count: res.count });
      }
    });
    add('trophy', 'Топ друзей', 'кто из друзей дальше ушёл', 'Открыть', async () => {
      const res = await platform.showFriendsTop(game.maxCatLevel);
      if (!res.success) panel.toast('Доступно внутри VK');
    });
  }
  add('crown', 'Позвать друга', 'награда за приглашение раз в день', 'Позвать', () => game.inviteFriends());
  add('cards', vk ? 'История ВКонтакте' : 'Поделиться', `покажи кота ${game.maxCatLevel} уровня`, 'Показать', async () => {
    const res = await platform.shareStory(game.maxCatLevel);
    if (!res.success) panel.toast('Доступно внутри VK');
    else eventTracker.trackShareTriggered('story');
  });
  if (platform.capabilities.community) {
    add('clan', 'Паблик «Двор империи»', 'новости и акции · +5 рубинов раз', 'Вступить', () => game.joinCourt());
  }
  if (vk) {
    const on = vault.data.notify === 'on';
    add('coin', 'Напоминания', 'о подарках и накопленном, не чаще раза в день', on ? 'Включены' : 'Включить', async () => {
      if (!(await game.enableReminders())) panel.toast('Доступно внутри VK');
      panel.refresh();
    }, on);
    add('chest', 'В избранное', 'чтобы не потерять игру', 'Добавить', async () => {
      const res = await platform.addToFavorites();
      panel.toast(res.success ? 'Добавлено' : 'Доступно внутри VK');
    });
  }
}

export default SocialModal;
