/** Косынка одному: правила и решатель из приложения solitaire, стол — klondikeBoard. */
import { completeMissions } from '../../game/missions.js';
import { el, button, loadSession, saveSession } from './shell.js';
import { createBoard } from './klondikeBoard.js';
import { apply, deal, score } from '../../game/minigames/patience/engine.js';
import { moves, solve, winnableSeed } from '../../game/minigames/patience/solver.js';
import { klondikeJoker } from '../../game/minigames/patience/joker.js';
import { vault } from '../../game/Vault.js';
import { FREE_UNDOS, PRICES, PRIZES } from '../../config/minigames.js';
import { cupWin } from '../../game/klondikeCup.js';
import { cupBar, openKlondikeCup } from './klondikeCupView.js';

const KEY = 'k';
const HISTORY = 200;

/**
 * @param {{chip?: () => HTMLElement|null, back?: () => void}} [nav]
 *   пока в очереди ждут соперника: плашка «ищем» над столом и куда ведёт «‹».
 */
export function openKlondike(shell, { chip = () => null, back = () => shell.home() } = {}) {
  let session = loadSession(KEY);
  let hint = null;
  let board = null;
  let cup = null;
  let bar = null;

  const save = () => saveSession(KEY, session);
  const screen = () => shell.screen('Косынка', { cls: 'mg-klondike', up: back });

  const newDeal = () => {
    if (!vault.useTicket()) {
      shell.sheet('Билеты кончились', 'Завтра будут новые бесплатные. Или возьми пачку в окне «Игры».',
        [['Понятно', 'mg-green', () => shell.home()]]);
      return;
    }
    screen();
    shell.body.append(el('p', 'mg-wait', 'Тасуем…'));
    // Решатель ищет выигрышный расклад — дать браузеру сначала показать «Тасуем…».
    setTimeout(() => {
      const seed = winnableSeed((Math.random() * 2 ** 32) >>> 0, 1);
      session = { state: deal(seed, 1), history: [], undos: 0, won: false, startedAt: Date.now() };
      hint = null;
      save();
      shell.track('minigame_start', { game: 'klondike' });
      // Пока тасовали, игрок мог уйти назад.
      if (shell.open && shell.body.querySelector('.mg-wait')) mount();
    }, 30);
  };

  /** Всё открыто и колода пуста — остаётся только складывать, делаем это за игрока. */
  const finishUp = (state) => {
    if (state.stock.length || state.waste.length || state.t.some((col) => col.down.length)) return state;
    let s = state;
    for (let found = true; found;) {
      found = false;
      for (let i = 0; i < 7; i++) {
        const next = apply(s, { from: `t${i}`, to: 'f' });
        if (next) { s = next; found = true; }
      }
    }
    return s;
  };

  /** Плашка турнира и кнопки меняются вместе со счётом, стол остаётся тем же. */
  const refresh = () => {
    const nextCup = cupBar(session, openCup);
    const nextBar = actions();
    cup.replaceWith(nextCup);
    bar.replaceWith(nextBar);
    cup = nextCup;
    bar = nextBar;
  };

  const win = async () => {
    session.won = true;
    const got = shell.reward(PRIZES.klondike);
    const points = cupWin(session.startedAt);
    shell.track('minigame_win', { game: 'klondike', points });
    completeMissions('klondike');
    save();
    refresh();
    const table = board;
    await table.cascade();
    if (!shell.open || !table.root.isConnected) return;
    shell.sheet('Пасьянс сошёлся!', `${got}. В турнир: +${points}.`, [
      ['Ещё расклад · 🎟 1', 'mg-green', newDeal],
      ['Таблица турнира', 'mg-blue', openCup],
      ['В меню игр', '', () => shell.home()]
    ]);
  };

  const commit = (moved) => {
    const next = finishUp(moved);
    session.history.push(session.state);
    if (session.history.length > HISTORY) session.history.shift();
    session.state = next;
    hint = null;
    shell.haptic('light');
    board.render(next);
    if (score(next) === 52 && !session.won) {
      win();
      return;
    }
    save();
    refresh();
  };

  // Назад из турнира — к тому же столу: openKlondike после победы сразу раздал бы новый за билет.
  const openCup = () => openKlondikeCup(shell, {
    running: Boolean(session && !session.won),
    back: () => mount(),
    play: newDeal
  });

  const move = (m) => {
    const next = apply(session.state, m);
    if (next) commit(next);
    return Boolean(next);
  };

  const actions = () => {
    const box = el('div', 'mg-actions');
    const free = Math.max(0, FREE_UNDOS - session.undos);
    box.append(
      button(free ? `Ход назад (${free})` : `Назад · 💎 ${PRICES.undo}`, 'mg-blue', () => {
        if (!session.history.length || session.won) return;
        if (session.undos >= FREE_UNDOS && !shell.spend(PRICES.undo, 'klondike_undo')) return;
        session.undos += 1;
        session.state = session.history.pop();
        hint = null;
        save();
        board.render(session.state);
        refresh();
      }),
      button(`Подсказка · 💎 ${PRICES.hint}`, 'mg-pink', () => {
        if (session.won || hint) return;
        const next = solve(session.state)?.[0] ?? moves(session.state)[0];
        if (!next) return shell.toast('Ходов не осталось');
        if (!shell.spend(PRICES.hint, 'klondike_hint')) return;
        hint = next;
        board.hint(hint);
      }),
      button(`Джокер · 💎 ${PRICES.joker}`, 'mg-pink', () => {
        if (session.won) return;
        const next = klondikeJoker(session.state);
        if (next && shell.spend(PRICES.joker, 'klondike_joker')) commit(next);
      }),
      button('Новый · 🎟 1', '', () => {
        if (session.won) return newDeal();
        shell.sheet('Бросить расклад?', 'Новый стоит ещё один билет.', [
          ['Да, новый', 'mg-pink', newDeal],
          ['Играю дальше', 'mg-green', null]
        ]);
      })
    );
    return box;
  };

  function mount() {
    screen();
    board = createBoard(move, () => shell.toast('Этой карте пока некуда'));
    cup = cupBar(session, openCup);
    bar = actions();
    const searching = chip();
    shell.body.append(...(searching ? [searching] : []), cup, board.root, bar);
    board.start(session.state);
    if (hint) board.hint(hint);
  }

  if (session?.state && !session.won) mount();
  else newDeal();
}
