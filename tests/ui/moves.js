/** Ходы и движения: перетаскивание, удержание, анимации, сквозные цепочки. Каждый шаг снимается «до» и «после». */
import * as x from './expect.js';

const film = { film: true };

/** Косынка за ход до победы: всё дома, кроме последнего короля. Раздана четыре минуты назад. */
function almostWon() {
  const suit = (i, n) => Array.from({ length: n }, (_, k) => i * 13 + k);
  const state = {
    stock: [], waste: [], draw: 1, f: [suit(0, 13), suit(1, 13), suit(2, 13), suit(3, 12)],
    t: Array.from({ length: 7 }, (_, i) => ({ down: [], up: i ? [] : [51] }))
  };
  return { state, history: [], undos: 0, won: false, startedAt: Date.now() - 4 * 60000 };
}

export const MOVES = [
  {
    id: 'merge', title: 'Поле: ходы котами', save: { cats: [2, 2, 3, 4, 5, 6, 7, 8, 9, 3] }, run: async (t) => {
      await t.step('Перетащить кота на такого же', () => t.dragCells(0, 1), [x.cats(-1), x.at(1, 3), x.at(0, 0)], film);
      await t.step('Перетащить кота в пустую клетку', () => t.dragCells(4, 22), [x.at(22, 5), x.at(4, 0), x.cats(0)], film);
      await t.step('Перетащить на кота другого уровня: вернулся', () => t.dragCells(3, 5), [x.sameCats], film);
      await t.step('Бросить кота мимо поля: вернулся', () => t.dragPoint(6, [205, 640]), [x.sameCats], film);
      await t.step('Тап по коту: выделился', () => t.tapCell(1), [x.sameCats, x.picture(0.0005)]);
      await t.step('Тап по такому же: соединились', () => t.tapCell(2), [x.cats(-1), x.at(2, 4)], film);
    }
  },
  {
    id: 'buy_hold', title: 'Покупка: короткое, медленное и долгое нажатие', save: { coins: 5e6 }, run: async (t) => {
      await t.step('Нажатие 330 мс покупает одного кота, не двух', () => t.press('Кнопка «Купить»', 330), [x.catsMore, x.coinsDown]);
      await t.step('Удержание 1,2 с покупает подряд', () => t.press('Кнопка «Купить»', 1200), [x.catsMore, x.coinsDown], film);
    }
  },
  {
    id: 'full', title: 'Поле заполнено', save: { coins: 9e7, max: 15, cats: Array.from({ length: 25 }, (_, i) => (i % 6) + 8) }, run: async (t) => {
      await t.step('Купить, когда нет места', () => t.tap('Кнопка «Купить»'), [x.sameCats, x.picture(0.0005)]);
      await t.step('Заполнить, когда нет места', () => t.tap('Кнопка «Заполнить»'), [x.sameCats, x.picture(0.0005)]);
      await t.step('Соединить разом много пар', () => t.tap('Кнопка «Соединить»'), [x.catsLess, x.gems(-5)], { film: true, wait: 6000 });
    }
  },
  {
    id: 'broke', title: 'Не хватает монет', save: { coins: 10 }, run: async (t) => {
      await t.step('Купить без монет: подсказка, сколько ждать', () => t.tap('Кнопка «Купить»'), [x.sameCats, x.says(/^Ещё .+/)]);
      await t.step('Заполнить без монет', () => t.tap('Кнопка «Заполнить»'), [x.sameCats, x.picture(0.0005)]);
    }
  },
  {
    id: 'no_pairs', title: 'Соединять нечего', save: { cats: [2, 3, 4, 5, 6, 7, 8, 9] }, run: async (t) => {
      await t.step('Соединить без пар: рубины целы', () => t.tap('Кнопка «Соединить»'), [x.sameCats, x.says('Нет пар')]);
    }
  },
  {
    id: 'income', title: 'Доход капает сам', live: true, run: async (t) => {
      await t.step('Подождать 2 секунды', () => t.sleep(2200), [x.coinsUp(500)], film);
    }
  },
  {
    id: 'video_lost', title: 'Телефон отнял видеокарту и вернул', run: async (t) => {
      await t.step('Главный экран: картинки и надписи на месте', () => t.loseVideo(), [x.samePicture, x.sameCats], film);
      await t.step('Открыть лавку', () => t.tap('Лавка'), [x.opens('ЛАВКА ИМПЕРИИ')]);
      await t.sleep(900);
      await t.step('Открытое окно: картинки и надписи на месте', () => t.loseVideo(), [x.samePicture], film);
      await t.step('Закрыть лавку', () => t.tap('Крестик'), [x.closes('ЛАВКА ИМПЕРИИ')]);
      await t.step('Второй раз подряд', () => t.loseVideo(), [x.samePicture]);
    }
  },
  {
    id: 'boost_start', title: 'Вход в игру, когда идёт ускорение ×2', live: true, save: { extra: { cat_empire_booster_expires_at: String(Date.now() + 36e5) } }, run: async (t) => {
      await t.step('Игра открылась, доход капает', () => t.sleep(2200), [x.coinsUp(1000), x.sameCats]);
    }
  },
  {
    id: 'deck', title: 'Лента Котопедии', run: async (t) => {
      await t.step('Смахнуть ленту вправо', () => t.swipeDeck(230), [x.picture(0.005), x.sameCats], film);
      await t.sleep(700);
      await t.step('Открыть карточку кота 1', () => t.tap('Карточка кота 1'), [x.says('Уровень 1 из 15')]);
      await t.step('Закрыть карточку', () => t.tap('Крестик'), [x.hides('Уровень 1 из 15')]);
      await t.step('Смахнуть ленту влево', () => t.swipeDeck(-230), [x.picture(0.005), x.sameCats], film);
    }
  },
  {
    id: 'new_cat', title: 'Новый кот', save: { cats: [9, 9, 2, 3] }, run: async (t) => {
      await t.step('Соединить двух лучших котов', () => t.dragCells(0, 1), [x.best(10), x.says('НОВЫЙ КОТИК!')], film);
      await t.step('Забрать награду', () => t.tap(/^Забрать/), [x.hides('НОВЫЙ КОТИК!')], film);
    }
  },
  {
    id: 'god', title: 'Кото-Бог и перелёт в новый мир', save: { max: 14, cats: [14, 14, 9], coins: 5e8 }, run: async (t) => {
      await t.step('Соединить двух котов 14 уровня', () => t.dragCells(0, 1), [x.best(15), x.says('КОТО-БОГ ПРОБУДИЛСЯ!'), x.gems(50)], film);
      await t.step('Лететь в дюны', () => t.tap(/^Лететь/), [x.best(2), x.shows('СОЗВАТЬ ВАССАЛОВ')], { film: true, wait: 10000 });
      await t.step('Созвать вассалов', () => t.tap('Созвать'), [x.vk('VKWebAppShowInviteBox'), x.gems(10)]);
    }
  },
  {
    id: 'god_later', title: 'Кото-Бог: лететь позже', save: { max: 14, cats: [14, 14, 9] }, run: async (t) => {
      await t.step('Соединить двух котов 14 уровня', () => t.dragCells(0, 1), [x.best(15), x.says('КОТО-БОГ ПРОБУДИЛСЯ!')]);
      await t.step('Позже: появилась кнопка портала', () => t.tap('Позже'), [x.hides('КОТО-БОГ ПРОБУДИЛСЯ!'), x.says(/порт|лет/i)]);
    }
  },
  {
    id: 'tutorial', title: 'Первый запуск', save: { fresh: true }, run: async (t) => {
      await t.step('Сделать первый ход по подсказке', () => t.dragCells(0, 1), [x.best(2), x.hides('Сдвинь двух котиков'), x.says('НОВЫЙ КОТИК!')], film);
      await t.step('Забрать награду: приходит подарок дня', () => t.tap(/^Забрать/), [x.hides('НОВЫЙ КОТИК!'), x.opens('ПОДАРОК ДНЯ')]);
      await t.step('Забрать подарок дня', () => t.tap('Забрать подарок'), [x.coinsUp(400)]);
    }
  },
  {
    id: 'tutorial_skip', title: 'Первый запуск: закрыть обучение', save: { fresh: true }, run: async (t) => {
      await t.step('Закрыть подсказку крестиком', () => t.tap('Крестик'), [x.hides('Сдвинь двух котиков'), x.sameCats]);
    }
  },
  {
    id: 'pay_cancel', title: 'Покупку отменили в окне VK', world: { buyFails: true }, open: "game.showRubyShop('qa','rubies')", run: async (t) => {
      await t.step('Нажать цену и отказаться', () => t.tap(/^Кошель/), [x.vk('VKWebAppShowOrderBox'), x.says('Покупка отменена'), x.gems(0)]);
    }
  },
  {
    id: 'no_vk', title: 'Игра открыта вне VK', world: { vk: false }, open: "game.showRubyShop('qa','rubies')", run: async (t) => {
      await t.step('Купить вне VK: честный отказ', () => t.tap(/^Кошель/), [x.says('Покупки здесь недоступны'), x.gems(0)]);
    }
  },
  {
    id: 'through', title: 'Окно не пропускает нажатия', open: 'game.showSettingsModal()', run: async (t) => {
      await t.step('Тап мимо окна по нижней панели', () => t.tapAt([45, 830]), [x.shows('НАСТРОЙКИ'), x.sameCats, x.gems(0)]);
    }
  },
  {
    id: 'cards', title: 'Косынка: ходы картами', then: ['Игры', 'Косынка › Играть · билет 1', 'Одному › Играть · билет 1'], run: async (t) => {
      await t.step('Открыть карту из колоды', () => t.tapDom('.kl-board [data-from="d"]'), [x.picture(0.003)], film);
      await t.step('Перетащить карту по подсказке решателя', () => t.dragCard(), [x.picture(0.003), x.shows('Ход назад (3)')], film);
      await t.step('Ход назад', () => t.tap('Ход назад (3)'), [x.says('Ход назад (2)'), x.picture(0.003)]);
      await t.step('Потянуть карту и бросить мимо: вернулась', () => t.dragCard([205, 700]), [x.shows('Ход назад (2)')], film);
    }
  },
  {
    id: 'klondike_win', title: 'Косынка: победа идёт в турнир', save: { extra: { cat_empire_mg_k: almostWon() } }, then: ['Игры', 'Косынка › Дальше', 'Одному › Дальше'], run: async (t) => {
      await t.step('Последняя карта домой', () => t.tapDom('.kl-card[data-id="51"]').then(() => t.sleep(3500)), [x.says('Пасьянс сошёлся'), x.says('В турнир: +150'), x.yard('/klondike/score'),
        x.stored('cat_empire_vault_v1', (v) => v.klondike.score === 150, 'очки турнира записаны')], film);
      await t.step('Из победы в таблицу', () => t.tap('Таблица турнира'), [x.opens('HTML: Турнир'), x.shows('Таблица недели')]);
      await t.step('Назад: стол, билет не потрачен', () => t.tap('Назад'), [x.opens('HTML: Косынка'), x.shows('Расклад собран'),
        x.stored('cat_empire_vault_v1', (v, was) => v.games.free === was.games.free, 'билеты на месте')]);
    }
  },
  {
    id: 'durak_play', title: 'Дурак: ход и ответ бота', then: ['Игры', 'Дурак › Играть · билет 1', 'С ботом › Играть'], run: async (t) => {
      await t.step('Сыграть картой', () => t.tapDom('.mg-can'), [x.picture(0.003)], { film: true, wait: 4000 });
      await t.sleep(2500);
      await t.step('Закончить свой ход', () => t.tap(/^(Бито|Беру|Хватит)$/), [x.picture(0.003)], film);
      await t.sleep(2500);
      await t.step('Ответить боту', () => t.tap(/^(Бито|Беру|Хватит)$/), [x.picture(0.003)], film);
    }
  }
];
