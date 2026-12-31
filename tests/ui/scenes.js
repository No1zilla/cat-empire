/**
 * Экраны игры и ожидания для каждой кнопки.
 *
 * Конвейер сам находит на экране все кнопки. Если для найденной кнопки нет строки в rules, это провал
 * «не описана»: новую кнопку нельзя добавить в игру, не сказав, что она должна делать.
 */
import { RUBY_PACKS, OFFERS, SUBSCRIPTION, votesWord } from '../../src/config/shopCatalog.js';
import { RUBY_SINKS } from '../../src/config/rewards.js';
import { CARD_BACKS, PRICES, TICKET_PACK } from '../../src/config/minigames.js';
import { weekId } from '../../src/config/week.js';
import { RELICS } from '../../src/config/treasury.js';
import { themeFor } from '../../src/game/Treasury.js';
import * as x from './expect.js';

const DAY = 864e5;
const dateKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const board = (levels) => levels.map((catLevel, slotIndex) => ({ slotIndex, catLevel })).filter((c) => c.catLevel);

/** Сохранение игрока: середина игры, 9 уровень. Поля можно переопределить. */
export function player({ coins = 154000, gems = 240, max = 9, cats = [2, 2, 4, 5, 6, 7, 8, 9], merges = 800, away = 0, daily = true, vault = {}, meta = {}, extra = {}, fresh = false } = {}) {
  if (fresh) return { cat_empire_first_seen_at: String(Date.now()) };
  const now = Date.now();
  return {
    cat_empire_tutorial_done: '1', cat_empire_tutorial_outcome: 'merge', cat_empire_first_merge_done: '1',
    cat_empire_last_coins: String(coins), cat_empire_last_gems: String(gems), cat_empire_last_max_level: String(max),
    cat_empire_last_total_bought: '900', cat_empire_last_total_merges: String(merges), cat_empire_grid_state: board(cats),
    cat_empire_last_updated_at: String(now - away), cat_empire_last_timestamp: String(now - away),
    cat_empire_first_seen_at: String(now - 3 * DAY),
    cat_empire_daily_v1: { lastClaimDate: dateKey(daily ? now : now - DAY), cycleDay: 1, streak: 1 },
    cat_empire_quests_v1: { date: dateKey(now), quests: [
      { id: 'merge_8', type: 'merge', target: 8, rewardGems: 3, title: 'Соедини 8 котиков', progress: 8, claimed: false },
      { id: 'buy_12', type: 'buy', target: 12, rewardGems: 3, title: 'Купи 12 котиков', progress: 5, claimed: false },
      { id: 'auto_1', type: 'auto_merge', target: 1, rewardGems: 2, title: 'Используй «Соединить»', progress: 1, claimed: true }] },
    cat_empire_vault_v1: {
      v: 1, notify: 'asked', pass: { season: '1', until: now + 20 * DAY, xp: 250, premium: false, free: [], paid: [] },
      days: { first: dateKey(now - 3 * DAY), daily: '', adDay: '', ads: 0 }, ...vault
    },
    cat_empire_meta_v1: { worldIndex: 1, bestByWorld: { 1: max }, ...meta },
    ...extra
  };
}

const price = (p) => `${p.votes} ${votesWord(p.votes)}`;
const SUB_END = Math.floor(Date.now() / 1000) + 20 * 86400;
/** Игрок с подпиской: то же отвечает поддельный сервер. */
const subscriber = (pendingCancel = false, save = {}) => ({
  world: { sub: { active: true, subscriptionId: '77', pendingCancel, nextBillTime: SUB_END } },
  save
});
const subBox = (action) => x.vk('VKWebAppShowSubscriptionBox', action);
const buys = (p, ...more) => [x.vk('VKWebAppShowOrderBox', p.id), x.says(`Готово: ${p.title}`), ...(p.rubies ? [x.gems(p.rubies)] : []), ...more];
const vaultHas = (text, test) => x.stored('cat_empire_vault_v1', test, text);
const shopTabs = [['Наборы', 'Сделка дня'], ['Крупные', 'Царский пир'], ['Навсегда', 'Золотой трон'], ['Рубины', 'Сокровищница'], ['Обмен', 'Мешок монет']];
const tabs = (list, active) => Object.fromEntries(list.map(([name, sign]) => [name, name === active ? [x.shows(sign)] : [x.says(sign)]]));
const cross = (title) => ({ Крестик: [x.closes(title)] });
const SHOP = 'ЛАВКА ИМПЕРИИ';
const YARD = 'ДВОР И ДРУЗЬЯ';
const CUP = 'HTML: Турнир';
const cupTickets = `+${TICKET_PACK.count} билет · руб. ${TICKET_PACK.cost}`;
const shop = (tab, name) => ({ open: `game.showRubyShop('qa','${tab}')`, rules: { ...cross(SHOP), ...tabs(shopTabs, name) } });
const offer = (p, ...more) => ({ [`${p.title} › ${price(p)}`]: buys(p, ...more) });
const yardTabs = [['Турнир', 'Кто больше сольёт'], ['Прайд', 'Собери свой прайд'], ['Друзья', 'Подарить друзьям']];
const deckCards = Object.fromEntries(Array.from({ length: 15 }, (_, i) => [`Карточка кота ${i + 1}`, i < 9 ? [x.shows(`Уровень ${i + 1} из 15`), x.says('Красавец!')] : [x.nothing]]));
/** Поддельный судья дурака: отвечает тем, что нужно снимку. Имя соперника выдуманное. */
function fakeDuel(start) {
  const real = window.fetch;
  const base = { ok: true, boot: 'qa', id: 'qa1', friend: false, reason: '' };
  let now = { ...base, status: start };
  const table = {
    ...base, status: 'playing', version: 5, opp: { name: 'Мурзик', level: 12, count: 5, away: false },
    you: [1, 14, 22, 8, 27, 33], table: [{ a: 3, d: 6 }, { a: 12, d: null }], trump: 3, trumpCard: 29, deckCount: 18,
    attacking: false, taking: false, myTurn: true, moves: [{ type: 'defend', card: 14 }, { type: 'defend', card: 27 }, { type: 'take' }],
    left: 23000, turnMs: 30000, said: { opp: { n: 2, seq: 1 }, me: null }, outcome: null
  };
  if (start === 'playing') now = table;
  if (start === 'finished') now = { ...table, status: 'finished', reason: 'cards', opp: { ...table.opp, count: 3 }, you: [], table: [], deckCount: 0, trumpCard: null, moves: [], myTurn: false, said: {}, outcome: 'win' };
  window.fetch = async (input, options = {}) => {
    const url = String(input?.url || input);
    if (!url.includes('/durak/')) return real(input, options);
    const path = url.split('/durak/')[1];
    if (path === 'quick') now = { ...base, status: 'searching' };
    if (path === 'room') now = { ...base, status: 'waiting', code: '0123456789' };
    if (path === 'leave') now = now.status === 'playing' ? { ...now, status: 'finished', reason: 'gave_up', outcome: 'lose', moves: [] } : { ...base, status: 'idle' };
    if (path === 'move') now = { ...now, version: now.version + 1, taking: true, myTurn: false, moves: [] };
    const data = path === 'claim' ? { ok: true, outcome: 'win' } : now;
    return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
  };
}
const duelServer = (start) => `(${fakeDuel})('${start}')`;
const window_ = (name, args) => `game.app.stage.addChild(${name}(${args}))`;
const HOARD = 'ЦАРСКИЙ КЛАД';
const theme = themeFor(weekId());
const step = (i) => new RegExp(`^${theme.targets[i]} \\S+ › Забрать$`).toString();
/** Клад игрока: ход события и собранные реликвии. */
const hoard = (n, claimed, items) => ({ extra: { cat_empire_treasury_v1: { v: 1, week: { id: weekId(), n, claimed }, items, sets: [], drops: { since: 0, date: '', count: 0 } } } });
const relicTiles = (rule) => Object.fromEntries(RELICS.map((r) => [`Реликвия ${r.name}`, rule]));

export const SCENES = [
  {
    id: 'board', title: 'Главный экран', optional: /^Карточка кота (1|2|13|14|15)$/, rules: {
      'Рубины в шапке': [x.opens(SHOP), x.shows('Сокровищница')],
      '+5': [x.vk('VKWebAppShowNativeAds'), x.gems(5)],
      Меню: [x.says('ИГРАТЬ')],
      'Кнопка «Купить»': [x.cats(1), x.coinsDown],
      'Кнопка «Заполнить»': [x.catsMore, x.coinsDown],
      'Кнопка «Соединить»': [x.catsLess, x.gems(-5)],
      'Котопедия: влево': [x.picture()], 'Котопедия: вправо': [x.picture()],
      Обучение: [x.says('Сдвинь двух котиков')],
      Лавка: [x.opens(SHOP)], Пропуск: [x.opens('СОБЫТИЯ'), x.says('С пропуском')], Колесо: [x.opens('СОБЫТИЯ'), x.says('Крутить бесплатно')],
      Двор: [x.opens(YARD), x.yard('/state')], Клад: [x.opens(HOARD), x.shows(theme.title)], Игры: [x.opens('HTML: Игры')],
      ...deckCards
    }
  },
  {
    id: 'hoard_week', title: 'Клад: событие недели', save: hoard(theme.targets[2], [0], [0, 1]), then: ['Клад'], rules: {
      ...cross(HOARD), 'Событие недели': [x.shows(theme.title)], Реликвии: [x.says('Собрано 2 из 12')],
      [step(1)]: [x.gems(5), x.income2], [step(2)]: [x.says('Новая реликвия')]
    }
  },
  {
    id: 'hoard_relics', title: 'Клад: реликвии', save: hoard(0, [], [0, 1, 2, 3, 4]), then: ['Клад'], rules: {
      ...cross(HOARD), 'Событие недели': [x.says(theme.title)], Реликвии: [x.shows('Собрано 5 из 12')], Забрать: [x.gems(40)],
      ...relicTiles([x.says('К коллекции')])
    }
  },
  {
    id: 'hoard_relic', title: 'Клад: реликвия', save: hoard(0, [], []), then: ['Клад', 'Реликвии', 'Реликвия Лунный амулет'], rules: {
      ...cross(HOARD), 'Событие недели': [x.says(theme.title)], Реликвии: [x.nothing], 'К коллекции': [x.says('Собрано 0 из 12')],
      'Купить за 80': [x.gems(-80), x.says('Уже в твоей коллекции')]
    }
  },
  {
    id: 'menu', title: 'Меню', open: 'game.showMainMenu()', rules: {
      ИГРАТЬ: [x.hides('ИГРАТЬ')], Подарок: [x.opens('ПОДАРОК ДНЯ')], Квесты: [x.opens('ЗАДАНИЯ ДНЯ')], Топ: [x.opens('ТОП ДВОРА')],
      Лавка: [x.opens(SHOP)], Друзья: [x.vk('VKWebAppShowInviteBox'), x.gemsUp], Котопедия: [x.opens('КОТОПЕДИЯ')],
      Паблик: [x.vk('VKWebAppJoinGroup'), x.gems(5)], Настройки: [x.opens('НАСТРОЙКИ')]
    }
  },
  {
    id: 'settings', title: 'Настройки', open: 'game.showSettingsModal()', rules: {
      ...cross('НАСТРОЙКИ'), Включён: [x.says('Выключен'), x.stored('cat_empire_sound_muted', (v) => v === 1, 'звук выключен и это сохранено')],
      Поделиться: [x.vk('VKWebAppShare'), x.says('Ссылка отправлена')], 'На стену': [x.vk('VKWebAppShowWallPostBox'), x.says('Пост на стене')],
      'Начать игру заново': [x.says('Точно?'), x.says('Стереть'), x.sameCats]
    }
  },
  {
    id: 'reset', title: 'Настройки: подтверждение сброса', open: 'game.showSettingsModal()', then: ['Начать игру заново'], rules: {
      ...cross('НАСТРОЙКИ'), Включён: [x.says('Выключен')], Поделиться: [x.vk('VKWebAppShare')], 'На стену': [x.vk('VKWebAppShowWallPostBox')],
      Стереть: { reload: true, wait: 9000, expect: [x.best(1), x.shows('Сдвинь двух котиков')] }, Оставить: [x.hides('Стереть'), x.sameCats]
    }
  },
  {
    id: 'daily', title: 'Подарок дня', save: { daily: false }, auto: 'ПОДАРОК ДНЯ', rules: {
      ...cross('ПОДАРОК ДНЯ'), 'Забрать подарок': [x.gems(10)], 'Забрать ×2 за ролик': [x.vk('VKWebAppShowNativeAds'), x.gems(20)]
    }
  },
  { id: 'daily_done', title: 'Подарок дня: уже забран', open: 'game.showDailyRewards()', rules: { ...cross('ПОДАРОК ДНЯ'), Хорошо: [x.closes('ПОДАРОК ДНЯ')] } },
  { id: 'quests', title: 'Задания дня', open: 'game.showDailyQuests()', rules: { ...cross('ЗАДАНИЯ ДНЯ'), '+3 › Забрать': [x.gems(3)] } },
  { id: 'top', title: 'Топ двора', open: 'game.showLeaderboard()', rules: { ...cross('ТОП ДВОРА') } },
  { id: 'shop_sets', title: 'Лавка: наборы', ...shop('sets', 'Наборы'), save: { vault: { piggy: { amount: 150, opens: 0 } } } },
  { id: 'shop_big', title: 'Лавка: крупные', ...shop('big', 'Крупные') },
  { id: 'shop_forever', title: 'Лавка: навсегда', ...shop('forever', 'Навсегда') },
  { id: 'shop_rubies', title: 'Лавка: рубины', ...shop('rubies', 'Рубины') },
  { id: 'shop_spend', title: 'Лавка: обмен', ...shop('spend', 'Обмен') },
  {
    id: 'shop_owned', title: 'Лавка: всё уже куплено', open: "game.showRubyShop('qa','forever')",
    save: { vault: { perm: { x2: true, auto: true, offline: true, noads: true }, games: { date: '', free: 0, bought: 0, spent: 0, backs: ['royal'], back: '' } } },
    rules: { ...cross(SHOP), ...tabs(shopTabs, 'Навсегда'), ...Object.fromEntries(['throne', 'helper', 'night', 'noads', 'deck'].map((k) => [`${OFFERS[k].title} › Есть`, [x.nothing]])) }
  },
  {
    id: 'shop_sub', title: 'Лавка: подписка действует', ...shop('sets', 'Наборы'), ...subscriber(), only: /подписка/,
    rules: { 'Царская подписка › Отменить': [subBox('"cancel"'), x.says('Подписка отменена'), x.says('Возобновить')] }
  },
  {
    id: 'shop_sub_cancelled', title: 'Лавка: подписка отменена', ...shop('sets', 'Наборы'), ...subscriber(true), only: /подписка/,
    rules: { 'Царская подписка › Возобновить': [subBox('"resume"'), x.says('Подписка возобновлена'), x.says('Отменить')] }
  },
  {
    id: 'shop_sub_forever', title: 'Лавка: подписчик покупает навсегда', ...shop('forever', 'Навсегда'), ...subscriber(), only: /Кот-помощник|Без рекламы/,
    rules: {
      [`${OFFERS.helper.title} › ${price(OFFERS.helper)}`]: buys(OFFERS.helper, vaultHas('помощник записан', (v) => v.perm.auto)),
      [`${OFFERS.noads.title} › ${price(OFFERS.noads)}`]: buys(OFFERS.noads, vaultHas('реклама отключена', (v) => v.perm.noads))
    }
  },
  {
    id: 'sub_board', title: 'Поле подписчика', ...subscriber(false, { gems: 2 }), only: /Соединить/,
    rules: { 'Кнопка «Соединить»': [x.catsLess, x.gems(0)] }
  },
  {
    id: 'pass', title: 'Царский пропуск', open: "game.showEvents('pass')", rules: {
      ...cross('СОБЫТИЯ'), 'Царский пропуск': [x.shows('С пропуском')], 'Колесо удачи': [x.says('Крутить бесплатно')],
      'Царский пропуск › 20 голосов': [x.vk('VKWebAppShowOrderBox', OFFERS.pass.id), x.says('Готово: Царский пропуск'), x.says('Твой пропуск')],
      '2 › Забрать': [x.minutes(15)], Назад: [x.says('16–20 из 20')], Дальше: [x.says('6–10 из 20')]
    }
  },
  {
    id: 'pass_paid', title: 'Царский пропуск: куплен', open: "game.showEvents('pass')", save: { vault: { pass: { season: '1', until: Date.now() + 20 * DAY, xp: 550, premium: true, free: [2], paid: [] } } }, rules: {
      ...cross('СОБЫТИЯ'), 'Царский пропуск': [x.shows('Твой пропуск')], 'Колесо удачи': [x.says('Крутить бесплатно')], Назад: [x.picture(0.01)], Дальше: [x.picture(0.01)],
      '1 › Забрать': [x.gems(20)], '2 › Забрать': [x.minutes(60)], '3 › Забрать': [x.income2], '4 › Забрать': [x.gems(5)], '4 › Забрать #2': [x.minutes(60)], '5 › Забрать': [x.cats(1)]
    }
  },
  {
    id: 'wheel', title: 'Колесо удачи', open: "game.showEvents('wheel')", rules: {
      ...cross('СОБЫТИЯ'), 'Царский пропуск': [x.says('С пропуском')], 'Колесо удачи': [x.shows('Крутить бесплатно')],
      'Крутить бесплатно': { wait: 7000, film: true, expect: [x.says('Получено'), x.says('завтра')] },
      '10 · ещё раз (осталось 10)': { wait: 7000, film: true, expect: [x.says('Получено'), x.says('осталось 9')] }
    }
  },
  {
    id: 'cup', title: 'Двор: турнир', open: "game.showSocial('cup')", ready: 'Кто больше сольёт', rules: {
      ...cross(YARD), Турнир: [x.shows('Кто больше сольёт')], Прайд: [x.says('Собери свой прайд')], Друзья: [x.says('Подарить друзьям')],
      [`Приз этой недели ×2 · ${price(OFFERS.cup)}`]: buys(OFFERS.cup), 'Прошлая неделя: 4-е место › Забрать': [x.yard('/reward/claim'), x.gems(30)]
    }
  },
  {
    id: 'pride_find', title: 'Двор: поиск прайда', open: "game.showSocial('pride')", ready: 'Собери свой прайд', rules: {
      ...cross(YARD), ...tabs(yardTabs, 'Прайд'), '‹': [x.picture()], '‹ #2': [x.picture()], '›': [x.picture()], '› #2': [x.picture()], Цвет: [x.picture(0.0005)],
      'Основать прайд': [x.yard('/pride/create'), x.says('Храбрые Усы')], 'Мягкие Лапы 2 › Полон': [x.nothing],
      ...Object.fromEntries([1, 3, 4, 5].map((i) => [`Мягкие Лапы ${i} › Вступить`, [x.yard('/pride/join'), x.says('Храбрые Усы')]]))
    }
  },
  {
    id: 'pride', title: 'Двор: свой прайд', before: 'window.__ui.yard.pride = window.__ui.pride', open: "game.showSocial('pride')", ready: 'Храбрые Усы', rules: {
      ...cross(YARD), Турнир: [x.says('Кто больше сольёт')], Прайд: [x.shows('Храбрые Усы')], Друзья: [x.says('Подарить друзьям')],
      Чат: [x.says('Мурка: Всем привет!')], 'Забрать подарки': [x.yard('/gifts/claim'), x.coinsUp(1000)], '‹': [x.says('Снежок')], '›': [x.says('Снежок')],
      'Выйти из прайда': [x.yard('/pride/leave'), x.says('Собери свой прайд')], 'Барсик › Подарен': [x.nothing],
      '› Подарить': [x.yard('/gift'), x.says('Подарок отправлен')], '› В гости': [x.yard('/empire'), x.says('В гостях: Мурка')]
    }
  },
  {
    id: 'chat', title: 'Двор: чат прайда', before: 'window.__ui.yard.pride = window.__ui.pride', open: "game.showSocial('pride')", ready: 'Храбрые Усы', then: ['Чат'], rules: {
      ...cross(YARD), Турнир: [x.says('Кто больше сольёт')], Прайд: [x.shows('Мурка: Всем привет!')], Друзья: [x.says('Подарить друзьям')], 'К прайду': [x.says('Выйти из прайда')],
      '*': [x.yard('/chat'), x.says('Ты: ')]
    }
  },
  {
    id: 'visit', title: 'Двор: в гостях', before: 'window.__ui.yard.pride = window.__ui.pride', open: "game.showSocial('pride')", ready: 'Храбрые Усы', then: ['Мурка › В гости'], rules: {
      ...cross(YARD), Турнир: [x.picture()], Прайд: [x.shows('В гостях: Мурка')], Друзья: [x.picture()], Вернуться: [x.says('Выйти из прайда')]
    }
  },
  {
    id: 'friends', title: 'Двор: друзья', open: "game.showSocial('friends')", ready: 'Подарить друзьям', rules: {
      ...cross(YARD), Турнир: [x.says('Кто больше сольёт')], Прайд: [x.says('Собери свой прайд')], Друзья: [x.shows('Подарить друзьям')], 'Забрать подарки': [x.yard('/gifts/claim'), x.coinsUp(1000)],
      'Подарить друзьям › Выбрать': [x.vk('VKWebAppGetFriends'), x.yard('/friends/gift'), x.says('Подарков отправлено: 2')],
      'Топ друзей › Открыть': [x.vk('VKWebAppShowLeaderBoardBox', '9')], 'Позвать друга › Позвать': [x.vk('VKWebAppShowInviteBox'), x.gemsUp],
      'История ВКонтакте › Показать': [x.vk('VKWebAppShowStoryBox', 'story_9.jpg')], 'Паблик «Двор империи» › Вступить': [x.vk('VKWebAppJoinGroup'), x.gems(5)],
      'Напоминания › Включить': [x.vk('VKWebAppAllowNotifications'), x.yard('/reminders'), x.says('Включены')], 'В избранное › Добавить': [x.vk('VKWebAppAddToFavorites'), x.says('Добавлено')]
    }
  },
  {
    id: 'starter', title: 'Ларец первого трона', open: 'game.showStarterTribute()', rules: {
      ...cross('ЛАРЕЦ ПЕРВОГО ТРОНА'), 'Открыть за 5 голосов': [x.vk('VKWebAppShowOrderBox', OFFERS.starter.id), x.gems(OFFERS.starter.rubies), x.income2],
      '+5 за ролик': [x.vk('VKWebAppShowNativeAds'), x.gems(5)], Потом: [x.closes('ЛАРЕЦ ПЕРВОГО ТРОНА')]
    }
  },
  {
    id: 'collection', title: 'Котопедия', open: 'game.openCollection()', rules: {
      ...cross('КОТОПЕДИЯ'), ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`Плитка кота ${i + 1}`, [x.shows(`Уровень ${i + 1} из 15`), x.says('Красавец!')]]))
    }
  },
  { id: 'cat', title: 'Карточка кота', open: 'game.openCollection()', then: ['Плитка кота 9'], rules: { Крестик: [x.hides('Красавец!')], 'Красавец!': [x.hides('Красавец!')] } },
  {
    id: 'no_rubies', title: 'Нужны рубины', save: { gems: 2, vault: { rescueDate: dateKey(Date.now()) } }, then: ['Кнопка «Соединить»'], rules: {
      ...cross('НУЖНЫ РУБИНЫ'), 'В лавку': [x.opens(SHOP)], '+5 за ролик': [x.vk('VKWebAppShowNativeAds'), x.gems(5)]
    }
  },
  {
    id: 'rescue', title: 'Сундук спасения', save: { gems: 2 }, then: ['Кнопка «Соединить»'], rules: {
      ...cross('СУНДУК СПАСЕНИЯ'), 'Забрать за 3 голоса': [x.vk('VKWebAppShowOrderBox', OFFERS.rescue.id), x.gems(OFFERS.rescue.rubies), x.income2], 'Другие наборы': [x.opens(SHOP)]
    }
  },
  {
    id: 'offline', title: 'С возвращением', save: { away: 3 * 36e5 }, auto: 'С ВОЗВРАЩЕНИЕМ!', rules: {
      Крестик: [x.closes('С ВОЗВРАЩЕНИЕМ!'), x.coinsUp(1000)], 'Забрать ×3': [x.vk('VKWebAppShowNativeAds'), x.coinsUp(3000)], Забрать: [x.closes('С ВОЗВРАЩЕНИЕМ!'), x.coinsUp(1000)]
    }
  },
  {
    id: 'ad_none', title: 'Ролика нет', world: { adFails: true }, open: 'game.showRubyAd()', ready: SHOP, rules: { ...cross(SHOP), ...tabs(shopTabs, 'Рубины'), '*': null }
  },
  { id: 'ration', title: 'Паёк по указу', save: { meta: { edictExpiresAt: Date.now() + 5 * DAY } }, only: /паёк|паек|указ/i, rules: { '*': [x.gems(8)] } },
  { id: 'portal', title: 'Портал в новый мир', save: { max: 15, cats: [15, 14], meta: { pendingFlight: true, godClaimedWorld: 1 } }, only: /порт|лет|дюн|мир/i, rules: { '*': { wait: 9000, film: true, expect: [x.best(2), x.says('СОЗВАТЬ ВАССАЛОВ')] } } },
  {
    id: 'lobby', title: 'Игры', then: ['Игры'], rules: {
      Назад: [x.closes()], 'Косынка › Играть · билет 1': [x.opens('HTML: Косынка')], 'Дурак › Играть · билет 1': [x.opens('HTML: Дурак')],
      '/^Билеты/': [x.gems(-15), x.says('Билеты: 10')], 'Лапка › Выбрана': [x.nothing],
      ...Object.fromEntries(CARD_BACKS.filter((b) => b.cost).map((b) => [`${b.title} › руб. ${b.cost}`, [x.gems(-b.cost), x.says('Выбрать')]])),
      'Царская › В лавке': [x.opens(SHOP), x.shows('Золотой трон')]
    }
  },
  {
    id: 'klondike_menu', title: 'Косынка: с кем играть', then: ['Игры', 'Косынка › Играть · билет 1'], rules: {
      Назад: [x.opens('HTML: Игры')], 'С живым игроком › Найти': [x.shows('Ищем соперника…')], 'Одному › Играть · билет 1': [x.shows('Ход назад')]
    }
  },
  {
    id: 'klondike', title: 'Косынка', then: ['Игры', 'Косынка › Играть · билет 1', 'Одному › Играть · билет 1'], rules: {
      Назад: [x.opens('HTML: Игры')], 'Топ ›': [x.opens(CUP), x.shows('Таблица недели'), x.yard('/klondike/state')], 'Ход назад (3)': [x.shows('Ход назад (3)')], [`Подсказка · руб. ${PRICES.hint}`]: [x.gems(-PRICES.hint), x.picture(0.0005)],
      [`Джокер · руб. ${PRICES.joker}`]: [x.gems(-PRICES.joker), x.picture()], 'Новый · билет 1': [x.says('Бросить расклад?')]
    }
  },
  {
    id: 'klondike_sheet', title: 'Косынка: новый расклад?', then: ['Игры', 'Косынка › Играть · билет 1', 'Одному › Играть · билет 1', 'Новый · билет 1'], rules: {
      'Да, новый': [x.hides('Бросить расклад?'), x.picture(0.02)], 'Играю дальше': [x.hides('Бросить расклад?')]
    }
  },
  {
    id: 'klondike_cup', title: 'Косынка: турнир', then: ['Игры', 'Косынка › Играть · билет 1', 'Одному › Играть · билет 1', 'Топ ›'], rules: {
      Назад: [x.opens('HTML: Косынка'), x.shows('Ход назад (3)')], 'Продолжить расклад': [x.opens('HTML: Косынка')],
      [cupTickets]: [x.gems(-TICKET_PACK.cost), x.says('Билетов добавлено')], Забрать: [x.yard('/klondike/claim'), x.gems(30)]
    }
  },
  {
    id: 'klondike_cup_offline', title: 'Косынка: турнир без связи', before: 'window.__ui.cupOffline = true', then: ['Игры', 'Косынка › Играть · билет 1', 'Одному › Играть · билет 1', 'Топ ›'], rules: {
      Назад: [x.opens('HTML: Косынка')], 'Продолжить расклад': [x.opens('HTML: Косынка')], [cupTickets]: [x.gems(-TICKET_PACK.cost)],
      Повторить: [x.shows('Нет связи с сервером'), x.yard('/klondike/state')]
    }
  },
  {
    id: 'durak', title: 'Дурак с ботом', then: ['Игры', 'Дурак › Играть · билет 1', 'С ботом › Играть'], optional: /^(Беру|Бито)$/, rules: {
      Назад: [x.opens('HTML: Игры')], [`Подсказка · руб. ${PRICES.hint}`]: [x.gems(-PRICES.hint), x.picture(0.0005)],
      [`Подсмотреть · руб. ${PRICES.peek}`]: [x.gems(-PRICES.peek), x.says('Карты видны')], Беру: [x.picture()], Бито: [x.picture()]
    }
  },
  {
    id: 'durak_menu', title: 'Дурак: с кем играть', then: ['Игры', 'Дурак › Играть · билет 1'], before: duelServer('idle'), rules: {
      Назад: [x.opens('HTML: Игры')], 'С живым игроком › Найти': [x.says('Ищем соперника…')], 'С другом › Позвать': [x.says('Ждём друга')],
      'С ботом › Играть': [x.says(/Твой ход|Отбивайся|Ходит бот/)]
    }
  },
  {
    id: 'durak_search', title: 'Дурак: ищем соперника', then: ['Игры', 'Дурак › Играть · билет 1', 'С живым игроком › Найти'], before: duelServer('idle'), rules: {
      Назад: [x.hides('Ищем соперника…')], Отмена: [x.hides('Ищем соперника…'), x.shows('С ботом')]
    }
  },
  {
    id: 'durak_room', title: 'Дурак: ждём друга', then: ['Игры', 'Дурак › Играть · билет 1', 'С другом › Позвать'], before: duelServer('idle'), rules: {
      Назад: [x.hides('Ждём друга')], Отмена: [x.hides('Ждём друга')], 'Отправить приглашение': [x.vk('VKWebAppShare', 'durak=0123456789'), x.says('Приглашение отправлено')]
    }
  },
  {
    id: 'durak_table', title: 'Дурак: стол против игрока', then: ['Игры', 'Дурак › Играть · билет 1'], before: duelServer('playing'), rules: {
      Назад: [x.says('Сдаться?')], Беру: [x.says(/жми «Хватит»|Ходит соперник/)], Фразы: [x.says('Что сказать?')], Сдаться: [x.says('Сдаться?')]
    }
  },
  {
    id: 'durak_phrases', title: 'Дурак: готовые фразы', then: ['Игры', 'Дурак › Играть · билет 1', 'Фразы'], before: duelServer('playing'), rules: { '*': [x.hides('Что сказать?')] }
  },
  {
    id: 'durak_won', title: 'Дурак: победа над игроком', then: ['Игры', 'Дурак › Играть · билет 1'], before: duelServer('finished'), rules: {
      'Ещё партию · билет 1': [x.says('Ищем соперника…')], 'В меню игр': [x.opens('HTML: Игры')]
    }
  },
  {
    id: 'poor_games', title: 'Игры: не хватает рубинов', save: { gems: 2 }, then: ['Игры', '/^Билеты/'], rules: { 'Открыть лавку': [x.opens(SHOP), x.shows('Сокровищница')], 'Не сейчас': [x.hides('Не хватает рубинов')] }
  }
];

const add = (id, rules) => Object.assign(SCENES.find((s) => s.id === id).rules, rules);
add('shop_sets', {
  [`${SUBSCRIPTION.title} › ${price(SUBSCRIPTION)}`]: [subBox('sub_royal_30'), x.says('Подписка включена: +15 рубинов!'), x.gems(SUBSCRIPTION.rubiesPerDay), x.says('Отменить')],
  ...offer(OFFERS.daily, vaultHas('билеты зачислены', (v) => v.games.bought >= OFFERS.daily.tickets)), ...offer(OFFERS.starter), ...offer(OFFERS.rescue, x.income2),
  ...offer(OFFERS.pass, vaultHas('пропуск включён', (v) => v.pass.premium)), ...offer(OFFERS.edict, x.income2), ...offer(OFFERS.piggy, vaultHas('копилка опустела', (v) => v.piggy.amount === 0))
});
add('shop_big', Object.fromEntries([OFFERS.feast, OFFERS.pharaoh, OFFERS.whole].map((p) => [`${p.title} › ${price(p)}`, buys(p, x.income2, vaultHas(`+${p.tickets} билетов`, (v) => v.games.bought === p.tickets))])));
add('shop_forever', {
  ...offer(OFFERS.throne, x.income2), ...offer(OFFERS.helper, vaultHas('помощник записан', (v) => v.perm.auto)), ...offer(OFFERS.night, vaultHas('дозор записан', (v) => v.perm.offline)),
  ...offer(OFFERS.noads, vaultHas('реклама отключена', (v) => v.perm.noads)), ...offer(OFFERS.deck, vaultHas('рубашка выдана', (v) => v.games.backs.includes('royal')))
});
add('shop_rubies', Object.fromEntries(RUBY_PACKS.map((p) => [`${p.title} › ${price(p)}`, buys(p)])));
add('shop_spend', Object.fromEntries(RUBY_SINKS.map((s) => [`${s.title} › ${s.cost}`, [x.gems(-s.cost), s.reward.coinsMin ? x.minutes(s.reward.coinsMin) : s.reward.boosterMin ? x.income2 : x.cats(1)]])));

/** Правило для кнопки: точное имя, начало имени, /регулярка/ или «*». undefined — не описана. */
export function ruleFor(scene, name) {
  const { rules } = scene;
  if (name in rules) return rules[name];
  const keys = Object.keys(rules);
  const re = keys.find((k) => k.startsWith('/') && new RegExp(k.slice(1, -1)).test(name));
  if (re) return rules[re];
  const tail = keys.find((k) => k.startsWith('› ') && name.replace(/ #\d+$/, '').endsWith(k));
  if (tail) return rules[tail];
  const head = keys.filter((k) => k !== '*' && k.length > 4 && name.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  if (head) return rules[head];
  return rules['*'];
}
