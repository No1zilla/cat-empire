/** Дурак против бота. */
import { completeMissions } from '../../game/missions.js';
import { el, button, cardFace, cardBack, catArt, loadSession, saveSession } from './shell.js';
import { apply, botMove, deal, legal, rankOf, suitOf, turn } from '../../game/minigames/durak.js';
import { vault } from '../../game/Vault.js';
import { PRICES, PRIZES } from '../../config/minigames.js';

const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
const KEY = 'd';
const BOT_DELAY = 700;

export const face = (card) => cardFace(RANKS[rankOf(card)], suitOf(card));

/** Свои карты по порядку: масти вместе, козыри в конце. */
export const sortHand = (cards, trump) => {
  const order = (c) => rankOf(c) + (suitOf(c) === trump ? 100 : suitOf(c) * 10);
  return [...cards].sort((a, b) => order(a) - order(b));
};

/** Сукно: колода с козырем и пары на столе. Общее с игрой против человека. */
export function feltNode({ deckCount, trumpCard, trump, table }) {
  const felt = el('div', 'mg-felt');
  const stock = el('div', 'mg-stock');
  if (deckCount) {
    const top = face(trumpCard);
    top.classList.add('mg-trump');
    stock.append(top);
    if (deckCount > 1) stock.append(cardBack());
    stock.append(el('small', 'mg-count', String(deckCount)));
  } else {
    stock.append(el('span', 'mg-trumpmark', ['♥\uFE0E', '♦\uFE0E', '♣\uFE0E', '♠\uFE0E'][trump]));
  }
  const pairs = el('div', 'mg-pairs');
  table.forEach((p) => {
    const pair = el('div', 'mg-pair');
    pair.append(face(p.a));
    if (p.d !== null) pair.append(face(p.d));
    pairs.append(pair);
  });
  felt.append(stock, pairs);
  return felt;
}

export function openDurak(shell) {
  let session = loadSession(KEY);
  let hint = null;
  let timer = null;

  const save = () => saveSession(KEY, session);
  // Окно могли закрыть или уйти в другой экран, пока бот «думал».
  const onScreen = () => shell.open && shell.body.classList.contains('mg-durak');

  const newDeal = () => {
    clearTimeout(timer);
    if (!vault.useTicket()) {
      shell.sheet('Билеты кончились', 'Завтра будут новые бесплатные. Или возьми пачку в окне «Игры».',
        [['Понятно', 'mg-green', () => shell.home()]]);
      return;
    }
    session = { state: deal(), peek: false, over: false };
    hint = null;
    save();
    shell.track('minigame_start', { game: 'durak' });
    render();
  };

  const finish = () => {
    const { winner } = session.state;
    let heading = 'Бот выиграл';
    let text = 'Дурак — это ты. Бывает.';
    if (!session.over) {
      session.over = true;
      if (winner === 0) {
        heading = 'Победа!';
        text = shell.reward(PRIZES.durak);
        shell.track('minigame_win', { game: 'durak' });
        completeMissions('durak');
      } else if (winner === 'draw') {
        heading = 'Ничья';
        text = shell.reward(PRIZES.durakDraw);
      }
      saveSession(KEY, null);
    }
    shell.sheet(heading, text, [
      ['Ещё партию · 🎟 1', 'mg-green', newDeal],
      ['В меню игр', '', () => shell.home()]
    ]);
  };

  const play = (move) => {
    const next = apply(session.state, move);
    if (!next) return;
    session.state = next;
    hint = null;
    shell.haptic('light');
    save();
    render();
  };

  function render() {
    const s = session.state;
    shell.screen('Дурак', { cls: 'mg-durak' });
    const mine = turn(s) === 0 && s.winner === null;
    const moves = mine ? legal(s) : [];

    const bot = el('div', 'mg-opponent');
    const who = el('img', 'mg-bot');
    who.src = catArt(11);
    who.alt = '';
    const botHand = el('div', 'mg-hand mg-bothand');
    s.hands[1].forEach((card) => botHand.append(session.peek ? face(card) : cardBack('')));
    bot.append(who, botHand, el('b', 'mg-botcount', String(s.hands[1].length)));

    const felt = feltNode({ deckCount: s.deck.length, trumpCard: s.trumpCard, trump: s.trump, table: s.table });

    const status = el('p', 'mg-status',
      s.winner !== null ? '' :
        !mine ? 'Ходит бот…' :
          s.attacker === 0 ? (s.taking ? 'Бот берёт: подкинь ещё или жми «Хватит»' : s.table.length ? 'Подкинь или «Бито»' : 'Твой ход') : 'Отбивайся');

    const hand = el('div', 'mg-hand mg-myhand');
    sortHand(s.hands[0], s.trump).forEach((card) => {
      const node = face(card);
      const move = moves.find((m) => m.card === card);
      if (move) {
        node.classList.add('mg-can');
        node.addEventListener('click', () => play(move));
      }
      else if (mine) node.classList.add('mg-dim');
      if (hint?.card === card) node.classList.add('mg-hint');
      hand.append(node);
    });

    const bar = el('div', 'mg-actions');
    const rest = moves.find((m) => m.card === undefined);
    if (rest) {
      const name = rest.type === 'take' ? 'Беру' : s.taking ? 'Хватит' : 'Бито';
      bar.append(button(name, `mg-green ${hint && hint.card === undefined ? 'mg-hint' : ''}`, () => play(rest)));
    }
    bar.append(
      button(`Подсказка · 💎 ${PRICES.hint}`, 'mg-pink', () => {
        if (!mine || hint) return;
        if (!shell.spend(PRICES.hint, 'durak_hint')) return;
        hint = botMove(s);
        render();
      }),
      button(session.peek ? 'Карты видны' : `Подсмотреть · 💎 ${PRICES.peek}`, 'mg-pink', () => {
        if (session.peek || s.winner !== null || !shell.spend(PRICES.peek, 'durak_peek')) return;
        session.peek = true;
        save();
        render();
      })
    );

    shell.body.append(bot, felt, status, hand, bar);

    clearTimeout(timer);
    if (s.winner !== null) finish();
    else if (!mine) timer = setTimeout(() => { if (onScreen()) play(botMove(session.state)); }, BOT_DELAY);
  }

  if (session?.state && session.state.winner === null) render();
  else newDeal();
}
