/**
 * Общее для карточных игр: HTML-слой поверх канваса, карты, деньги.
 * Карты — обычный DOM: перетаскивание и вёрстка выходят проще и чётче, чем в Pixi.
 */
import './minigames.css';
import { getPlatform } from '../../platform/index.js';
import { storageService } from '../../services/StorageService.js';
import { eventTracker } from '../../analytics/EventTracker.js';
import { vault } from '../../game/Vault.js';
import { coinsForMinutes } from '../../game/rewards.js';
import { CARD_BACKS } from '../../config/minigames.js';
import { publicAsset } from '../../utils/publicAsset.js';
import { UIUtils } from '../../utils/UIUtils.js';
import { eventBus } from '../../utils/EventBus.js';

export const catArt = (level) => publicAsset(`assets/v2/cat_${level}.webp`);

export function el(tag, cls = '', text = '') {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) setText(node, text);
  return node;
}

const MARKS = { '💎': ['icon_ruby', 'рубинов'], '🎟': ['icon_ticket', 'билет'] };

/** «💎» и «🎟» в строке рисуются картинками из игры, а не системными эмодзи. */
function setText(node, text) {
  text.split(/(💎|🎟)/u).forEach((part) => {
    if (!MARKS[part]) {
      node.append(part);
      return;
    }
    const [art, alt] = MARKS[part];
    const img = document.createElement('img');
    img.className = 'mg-ruby';
    img.src = publicAsset(`assets/v2/${art}.webp`);
    img.alt = alt;
    node.append(img);
  });
}

export function button(text, cls, onTap) {
  const node = el('button', `mg-btn ${cls || ''}`, text);
  node.type = 'button';
  node.addEventListener('click', onTap);
  return node;
}

const SUITS = ['♥\uFE0E', '♦\uFE0E', '♣\uFE0E', '♠\uFE0E'];
const FACE_CATS = { J: 9, Q: 14, K: 15 };

export function cardFace(rank, suit) {
  const node = el('div', `mg-card ${suit < 2 ? 'red' : 'black'}`);
  node.append(el('b', 'mg-corner', `${rank}${SUITS[suit]}`));
  if (FACE_CATS[rank]) {
    const img = el('img', 'mg-face');
    img.src = catArt(FACE_CATS[rank]);
    img.alt = '';
    img.draggable = false;
    node.append(img);
  } else {
    node.append(el('i', 'mg-pip', SUITS[suit]));
  }
  return node;
}

export function cardBack(id = vault.data.games.back) {
  const back = CARD_BACKS.find((b) => b.id === id) || CARD_BACKS[0];
  const node = el('div', `mg-card mg-back mg-back-${back.id || 'paw'}`);
  if (back.cat) {
    const img = el('img', 'mg-face');
    img.src = catArt(back.cat);
    img.alt = '';
    img.draggable = false;
    node.append(img);
  } else {
    node.append(el('i', 'mg-pip', '🐾'));
  }
  return node;
}

export function loadSession(key) {
  try { return JSON.parse(localStorage.getItem(`cat_empire_mg_${key}`) || 'null'); } catch (e) { return null; }
}

/** Партия переживает закрытие окна и перезагрузку: билет за неё уже отдан. */
export function saveSession(key, value) {
  try {
    if (value) localStorage.setItem(`cat_empire_mg_${key}`, JSON.stringify(value));
    else localStorage.removeItem(`cat_empire_mg_${key}`);
  } catch (e) {}
}

export function createShell(game, onClose) {
  const { economy } = game;
  const root = el('div', 'mg-root');
  root.style.setProperty('--wood', `url("${publicAsset('assets/v2/wood.webp')}")`);
  const column = el('div', 'mg-column');
  const head = el('header', 'mg-head');
  const back = button('‹', 'mg-round', () => shell.back());
  const title = el('h1');
  const wallet = el('div', 'mg-wallet');
  const body = el('main', 'mg-body');
  const note = el('div', 'mg-toast');
  head.append(back, title, wallet);
  column.append(head, body, note);
  root.append(column);
  document.body.append(root);

  let noteTimer = null;
  const persist = () => {
    game._saveToLocalStorage();
    storageService.persistCurrency({ gems: economy.gems, coins: economy.coins }).catch(() => {});
  };

  const shell = {
    game,
    economy,
    body,
    home: null,
    atHome: true,
    /** Куда ведёт «назад» с вложенного экрана, если не в меню игр. */
    up: null,

    screen(name, { home = false, cls = '', up = null } = {}) {
      shell.atHome = home;
      shell.up = up;
      title.textContent = name;
      body.className = `mg-body ${cls}`;
      body.replaceChildren();
      shell.refreshWallet();
    },

    back() {
      if (shell.up) return shell.up();
      if (!shell.atHome && shell.home) return shell.home();
      shell.close();
    },

    close() {
      clearTimeout(noteTimer);
      root.remove();
      game._refreshAfterPurchase();
      if (onClose) onClose();
    },

    get open() {
      return root.isConnected;
    },

    refreshWallet() {
      wallet.replaceChildren(
        el('span', '', `🎟 ${vault.ticketsLeft()}`),
        el('span', 'mg-gems', `💎 ${UIUtils.formatNumber(economy.gems)}`)
      );
    },

    toast(text) {
      note.textContent = text;
      note.classList.add('show');
      clearTimeout(noteTimer);
      noteTimer = setTimeout(() => note.classList.remove('show'), 2200);
    },

    /** Списать рубины; при нехватке — позвать в лавку. */
    spend(cost, item) {
      if (economy.gems < cost) {
        eventTracker.trackActionBlocked('no_rubies', { context: item, cost, balance: economy.gems });
        shell.sheet('Не хватает рубинов', `Нужно ${cost}, есть ${economy.gems}.`, [
          ['Открыть лавку', 'mg-green', () => { shell.close(); game.showRubyShop('minigames', 'rubies'); }],
          ['Не сейчас', '', null]
        ]);
        return false;
      }
      economy.spendGems(cost);
      eventTracker.track('rubies_spent', { item, rubies: cost });
      persist();
      shell.refreshWallet();
      return true;
    },

    /** @returns {string} что получил игрок. */
    reward({ coinsMin, xp }) {
      const coins = coinsForMinutes(economy.incomePerSecond, coinsMin);
      economy.coins += coins;
      economy.recalcAfterMerge();
      vault.addXp(xp);
      persist();
      shell.refreshWallet();
      return `+${UIUtils.formatNumber(coins)} монет и ${xp} очков пропуска`;
    },

    /** Приз турнира: рубины сразу в кошелёк и в сохранение. */
    addGems(amount) {
      economy.addGems(amount);
      persist();
      shell.refreshWallet();
    },

    sheet(heading, text, actions) {
      const veil = el('div', 'mg-veil');
      const box = el('div', 'mg-sheet');
      box.append(el('h2', '', heading), el('p', '', text));
      actions.forEach(([name, cls, run]) => box.append(button(name, cls, () => { veil.remove(); if (run) run(); })));
      veil.append(box);
      body.append(veil);
    },

    haptic(style = 'light') {
      try { getPlatform().haptic(style); } catch (e) {}
    },

    track(event, props) {
      eventTracker.track(event, props);
      if (event === 'minigame_win') eventBus.emit('MINIGAME_WIN', props);
    }
  };
  return shell;
}
