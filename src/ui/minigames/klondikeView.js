/** Косынка: правила и решатель из приложения solitaire, свой только вид. */
import { completeMissions } from '../../game/missions.js';
import { el, button, cardFace, cardBack, loadSession, saveSession } from './shell.js';
import { apply, bestTarget, deal, rankOf, score, suitOf } from '../../game/minigames/patience/engine.js';
import { moves, solve, winnableSeed } from '../../game/minigames/patience/solver.js';
import { klondikeJoker } from '../../game/minigames/patience/joker.js';
import { vault } from '../../game/Vault.js';
import { FREE_UNDOS, PRICES, PRIZES } from '../../config/minigames.js';
import { cupWin } from '../../game/klondikeCup.js';
import { cupBar, openKlondikeCup } from './klondikeCupView.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const KEY = 'k';
const HISTORY = 200;

export function openKlondike(shell) {
  let session = loadSession(KEY);
  let hint = null;
  let ignoreClick = false;

  const save = () => saveSession(KEY, session);

  const newDeal = () => {
    if (!vault.useTicket()) {
      shell.sheet('Билеты кончились', 'Завтра будут новые бесплатные. Или возьми пачку в окне «Игры».',
        [['Понятно', 'mg-green', () => shell.home()]]);
      return;
    }
    shell.screen('Косынка');
    shell.body.append(el('p', 'mg-wait', 'Тасуем…'));
    // Решатель ищет выигрышный расклад — дать браузеру сначала показать «Тасуем…».
    setTimeout(() => {
      const seed = winnableSeed((Math.random() * 2 ** 32) >>> 0, 1);
      session = { state: deal(seed, 1), history: [], undos: 0, won: false, startedAt: Date.now() };
      save();
      shell.track('minigame_start', { game: 'klondike' });
      // Пока тасовали, игрок мог уйти назад.
      if (shell.open && shell.body.querySelector('.mg-wait')) render();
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

  const commit = (moved) => {
    const next = finishUp(moved);
    session.history.push(session.state);
    if (session.history.length > HISTORY) session.history.shift();
    session.state = next;
    hint = null;
    shell.haptic('light');
    if (score(next) === 52 && !session.won) {
      session.won = true;
      const got = shell.reward(PRIZES.klondike);
      const points = cupWin(session.startedAt);
      shell.track('minigame_win', { game: 'klondike', points });
      completeMissions('klondike');
      save();
      render();
      shell.sheet('Пасьянс сошёлся!', `${got}. В турнир: +${points}.`, [
        ['Ещё расклад · 🎟 1', 'mg-green', newDeal],
        ['Таблица турнира', 'mg-blue', openCup],
        ['В меню игр', '', () => shell.home()]
      ]);
      return;
    }
    save();
    render();
  };

  // Назад из турнира — к тому же столу: openKlondike после победы сразу раздал бы новый за билет.
  const openCup = () => openKlondikeCup(shell, {
    running: Boolean(session && !session.won),
    back: () => render(),
    play: newDeal
  });

  const move = (m) => {
    const next = apply(session.state, m);
    if (next) commit(next);
    return Boolean(next);
  };

  const tap = (from, n) => {
    if (from === 'd') return move({ from });
    const to = bestTarget(session.state, from, n);
    if (to) move({ from, to, n });
    else shell.toast('Этой карте пока некуда');
  };

  /** Тянуть можно стопку целиком; короткое касание — обычный тап. */
  const drag = (node, from, n) => {
    node.addEventListener('pointerdown', (down) => {
      const stack = from[0] === 't'
        ? [...node.parentElement.querySelectorAll('.mg-card')].slice(-n)
        : [node];
      let moved = false;
      const onMove = (e) => {
        const dx = e.clientX - down.clientX;
        const dy = e.clientY - down.clientY;
        if (!moved && Math.hypot(dx, dy) < 8) return;
        moved = true;
        stack.forEach((c) => { c.classList.add('mg-drag'); c.style.transform = `translate(${dx}px, ${dy}px)`; });
      };
      const onUp = (e) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        if (!moved) return;
        ignoreClick = true;
        setTimeout(() => { ignoreClick = false; }, 0);
        const under = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.dataset?.to);
        if (!under || !move({ from, to: under.dataset.to, n })) render();
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
  };

  const face = (card, from, n = 1) => {
    const node = cardFace(RANKS[rankOf(card)], suitOf(card));
    if (from) {
      node.addEventListener('click', (e) => { e.stopPropagation(); if (!ignoreClick) tap(from, n); });
      drag(node, from, n);
      if (hint?.from === from && (hint.n || 1) === n) node.classList.add('mg-hint');
    }
    return node;
  };

  const pile = (to, content, extra = '') => {
    const node = el('div', `mg-slot ${extra}`);
    if (to) node.dataset.to = to;
    if (to && hint?.to === to) node.classList.add('mg-hint');
    if (content) node.append(content);
    return node;
  };

  const actions = () => {
    const bar = el('div', 'mg-actions');
    const free = Math.max(0, FREE_UNDOS - session.undos);
    bar.append(
      button(free ? `Ход назад (${free})` : `Назад · 💎 ${PRICES.undo}`, 'mg-blue', () => {
        if (!session.history.length || session.won) return;
        if (session.undos >= FREE_UNDOS && !shell.spend(PRICES.undo, 'klondike_undo')) return;
        session.undos += 1;
        session.state = session.history.pop();
        hint = null;
        save();
        render();
      }),
      button(`Подсказка · 💎 ${PRICES.hint}`, 'mg-pink', () => {
        if (session.won || hint) return;
        const next = solve(session.state)?.[0] ?? moves(session.state)[0];
        if (!next) return shell.toast('Ходов не осталось');
        if (!shell.spend(PRICES.hint, 'klondike_hint')) return;
        hint = next;
        render();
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
    return bar;
  };

  function render() {
    const s = session.state;
    shell.screen('Косынка', { cls: 'mg-klondike' });
    const top = el('div', 'mg-row');
    for (let i = 0; i < 4; i++) {
      const card = s.f[i].at(-1);
      top.append(pile('f', card === undefined ? el('span', 'mg-ghost', 'A') : face(card, `f${i}`)));
    }
    top.append(el('div', 'mg-slot mg-empty'));
    const waste = s.waste.at(-1);
    top.append(pile('', waste === undefined ? null : face(waste, 'w')));
    const stock = pile('', s.stock.length ? cardBack() : el('span', 'mg-ghost', s.waste.length ? '↻' : ''));
    stock.addEventListener('click', () => tap('d'));
    if (s.stock.length) stock.append(el('small', 'mg-count', String(s.stock.length)));
    if (hint?.from === 'd') stock.classList.add('mg-hint');
    top.append(stock);

    const table = el('div', 'mg-row mg-table');
    s.t.forEach((col, i) => {
      const column = el('div', 'mg-pilecol');
      column.dataset.to = `t${i}`;
      if (hint?.to === `t${i}`) column.classList.add('mg-hint');
      col.down.forEach(() => column.append(cardBack()));
      col.up.forEach((card, k) => {
        const node = face(card, `t${i}`, col.up.length - k);
        node.dataset.to = `t${i}`;
        column.append(node);
      });
      // Длинная колонка сжимается, чтобы не уезжать под кнопки.
      const count = col.down.length + col.up.length;
      if (count > 11) column.classList.add('mg-tight');
      table.append(column);
    });

    shell.body.append(cupBar(session, openCup), top, table, actions());
  }

  if (session?.state && !session.won) render();
  else newDeal();
}
