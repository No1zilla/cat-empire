/** Косынка с живым игроком: выбор, очередь и гонка на одном раскладе. Судит сервер. */
import './durakOnline.css';
import { el, button, cardBack, catArt, loadSession, saveSession } from './shell.js';
import { openKlondike } from './klondikeView.js';
import { createBoard } from './klondikeBoard.js';
import { apply } from '../../game/minigames/patience/engine.js';
import { klondikeRequest } from '../../api/durak.js';
import { completeMissions } from '../../game/missions.js';
import { cupWin } from '../../game/klondikeCup.js';
import { vault } from '../../game/Vault.js';
import { PRIZES } from '../../config/minigames.js';
import { DURAK_PHRASES } from '../../config/durakOnline.js';
import { OFFER_SOLO_MS, POLL_MS, SYNC_MS } from '../../config/klondikeOnline.js';
import { publicAsset } from '../../utils/publicAsset.js';

/** За что уже отдан билет: { id, boot, done }. */
const PAID = 'ko';
const BATCH = 100;

/** Растёт при каждой смене своего экрана: опросы прошлого замолкают. */
let run = 0;
/** Запросы идут по одному: «отмена» не должна обогнать опрос, который уже в пути. */
let queue = Promise.resolve();
/** Место в очереди: живёт, пока игрок в косынке, даже если он раскладывает один. */
let search = null;

const call = (path, body) => {
  const next = queue.then(() => klondikeRequest(path, body));
  queue = next.catch(() => {});
  return next;
};
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const alive = (shell, token, cls) => token === run && shell.open && shell.body.classList.contains(cls);
/** Игрок всё ещё в косынке: меню, ожидание, стол или турнир. */
const inKlondike = (shell) => shell.open && ['mg-kmenu', 'mg-kwait', 'mg-klondike', 'mg-cup']
  .some((cls) => shell.body.classList.contains(cls));
const time = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const soloRunning = () => {
  const saved = loadSession('k');
  return Boolean(saved?.state && !saved.won);
};

function screen(shell, cls, up = null) {
  run += 1;
  shell.screen('Косынка', { cls, up });
  // Сукно стола: адрес картинки зависит от того, где лежит игра.
  shell.body.closest('.mg-root').style.setProperty('--felt', `url("${publicAsset('assets/v2/felt.webp')}")`);
  return run;
}

function sheet(shell, heading, text, actions) {
  shell.body.querySelectorAll('.mg-veil').forEach((v) => v.remove());
  shell.sheet(heading, text, actions);
}

function hasTicket(shell) {
  if (vault.ticketsLeft()) return true;
  sheet(shell, 'Билеты кончились', 'Завтра будут новые бесплатные. Или возьми пачку в окне «Игры».',
    [['Понятно', 'mg-green', () => shell.home()]]);
  return false;
}

export function openKlondikeMenu(shell) {
  // Окно закрывали и открыли заново — прежнее место в очереди не считается.
  if (search && search.shell !== shell) stopSearch();
  if (search) return showWait(shell);
  resume(shell, showMenu(shell));
}

function showMenu(shell) {
  const token = screen(shell, 'mg-kmenu mg-dmenu');
  const tile = (art, title, hint, label, cls, tap) => {
    const node = el('section', 'mg-tile');
    const img = el('img', 'mg-mark');
    img.src = publicAsset(`assets/v2/${art}.webp`);
    img.alt = '';
    const text = el('div');
    text.append(el('h2', '', title), el('p', '', hint));
    node.append(img, text, button(label, cls, tap));
    shell.body.append(node);
  };
  tile('cat_10', 'С живым игроком', 'Один расклад на двоих: кто быстрее', 'Найти', 'mg-green', () => startSearch(shell));
  const running = soloRunning();
  tile('icon_cards', 'Одному', running ? 'Расклад не окончен' : 'Пасьянс и турнир недели', running ? 'Дальше' : 'Играть · 🎟 1', 'mg-pink', () => {
    run += 1;
    openKlondike(shell);
  });
  shell.body.append(el('p', 'mg-note', `Гонка стоит 🎟 1 и списывается, только когда игра началась. Карта домой бьёт соперника на 2, открытая — на 1. Победа — монеты за ${PRIZES.klondike.coinsMin} минут дохода.`));
  return token;
}

/** Гонка или приз, оставшиеся с прошлого раза. Меню не ждёт ответа. */
async function resume(shell, token) {
  const view = await call('state');
  if (!view || !alive(shell, token, 'mg-kmenu')) return;
  if (view.status === 'playing' || view.status === 'finished') table(shell, view);
  else if (view.status === 'pending') startSearch(shell, view);
  else if (view.status === 'searching') call('leave', {});
  else {
    const paid = loadSession(PAID);
    // Сервер перезапустился или оба пропали: гонку никто не выиграл.
    if (paid && !paid.done && (view.status === 'cancelled' ? paid.id === view.id : paid.boot !== view.boot)) {
      refund(shell);
      shell.toast('Гонка прервалась, билет вернули');
    }
  }
}

function refund(shell) {
  const paid = loadSession(PAID);
  if (!paid || paid.done) return;
  vault.addTickets(1);
  saveSession(PAID, { ...paid, done: true });
  shell.refreshWallet();
}

/** Билет уходит один раз на гонку и только когда она началась. */
function pay(shell, view) {
  if (loadSession(PAID)?.id === view.id) return;
  vault.useTicket();
  saveSession(PAID, { id: view.id, boot: view.boot, done: false });
  shell.track('minigame_start', { game: 'klondike', online: true });
  shell.refreshWallet();
}

// ---------- очередь ----------

function startSearch(shell, first) {
  if (!first && !hasTicket(shell)) return;
  stopSearch(false);
  const mine = { shell, since: Date.now(), offered: false, found: null, chip: null };
  mine.chip = button('', 'mg-blue kl-chip', () => showWait(shell));
  search = mine;
  showWait(shell);
  clock(mine);
  poll(mine, first);
}

function stopSearch(leave = true) {
  if (!search) return;
  search.chip.remove();
  search = null;
  if (leave) call('leave', {});
}

async function cancelWait(shell) {
  stopSearch(false);
  const token = showMenu(shell);
  const view = await call('leave', {});
  // Гонка успела начаться, пока шла отмена.
  if (view?.status === 'playing' && alive(shell, token, 'mg-kmenu')) table(shell, view);
}

function medal(level, name, cls = '') {
  const box = el('div', `mg-medal ${cls}`);
  if (level) {
    const img = el('img');
    img.src = catArt(level);
    img.alt = '';
    box.append(img);
  } else {
    box.append(el('i', '', '?'));
  }
  box.append(el('b', '', name));
  return box;
}

function showWait(shell) {
  if (!search) return showMenu(shell);
  const { found, offered, since } = search;
  screen(shell, 'mg-kwait mg-dwait', () => cancelWait(shell));
  const versus = el('div', 'mg-versus');
  versus.append(
    medal(shell.game.maxCatLevel || 1, 'Ты'),
    el('span', 'mg-vs', 'VS'),
    found ? medal(found.level, found.name) : medal(0, 'Соперник', 'mg-unknown')
  );
  const deck = el('div', 'mg-shuffle');
  deck.append(cardBack(), cardBack(), cardBack());
  const bar = el('div', 'mg-actions mg-waitbar');
  if (offered && !found) bar.append(button('Разложить пока одному', 'mg-pink mg-big', () => goSolo(shell)));
  bar.append(button('Отмена', 'mg-big', () => cancelWait(shell)));
  shell.body.append(
    versus,
    el('h2', 'mg-waithead', found ? 'Соперник найден!' : 'Ищем соперника…'),
    el('p', 'mg-clock', time(Date.now() - since)),
    deck,
    el('p', 'mg-note', 'Один расклад на двоих, играете одновременно.'),
    bar
  );
}

/** Одному, не выходя из очереди. На последний билет — только вместо гонки. */
function goSolo(shell) {
  run += 1;
  if (!soloRunning() && vault.ticketsLeft() < 2) {
    stopSearch();
    openKlondike(shell);
    return;
  }
  openKlondike(shell, {
    chip: () => search?.chip ?? null,
    back: () => (search ? showWait(shell) : shell.home())
  });
}

/** Секунды ожидания на экране и на плашке; через пять — предложение разложить одному. */
function clock(mine) {
  if (search !== mine) return;
  const { shell } = mine;
  const passed = Date.now() - mine.since;
  mine.chip.textContent = `Ищем соперника… ${time(passed)} · к очереди`;
  const waiting = shell.body.classList.contains('mg-kwait');
  if (waiting) {
    const shown = shell.body.querySelector('.mg-clock');
    if (shown) shown.textContent = time(passed);
  }
  if (waiting && !mine.offered && !mine.found && passed >= OFFER_SOLO_MS) {
    mine.offered = true;
    showWait(shell);
    const last = !soloRunning() && vault.ticketsLeft() < 2;
    sheet(shell, 'Пока никого нет', last
      ? 'Можно разложить пасьянс, но это последний билет: из очереди придётся выйти.'
      : 'Разложи пока один: место в очереди за тобой. Найдётся соперник — сразу к нему.', [
      ['Разложить пока одному', 'mg-green', () => goSolo(shell)],
      ['Просто ждать', '', null]
    ]);
  }
  setTimeout(() => clock(mine), 250);
}

async function poll(mine, first) {
  const { shell } = mine;
  let view = first !== undefined ? first : await call('quick', {});
  let fails = 0;
  while (search === mine) {
    if (!inKlondike(shell)) {
      stopSearch();
      if (shell.open) shell.toast('Вышли из очереди');
      return;
    }
    const matched = view?.status === 'pending' || view?.status === 'playing';
    if (matched && !vault.ticketsLeft() && loadSession(PAID)?.id !== view.id) {
      // Последний билет ушёл на расклад, пока ждали.
      stopSearch(false);
      call('leave', { id: view.id });
      showMenu(shell);
      hasTicket(shell);
      return;
    }
    if (view?.status === 'playing') {
      stopSearch(false);
      return table(shell, view);
    }
    fails = view ? 0 : fails + 1;
    if (fails === 3) shell.toast('Сервер не отвечает, пробуем ещё');
    if (view?.status === 'pending' && !mine.found) {
      mine.found = view.opp;
      showWait(shell);
    } else if (view && view.status !== 'pending' && mine.found) {
      mine.found = null;
      showWait(shell);
      shell.toast('Соперник не дождался. Ты снова в очереди');
    }
    await sleep(POLL_MS);
    if (search !== mine) return;
    // Соперник не отозвался или сервер нас забыл — встаём в очередь заново.
    const again = !view || ['cancelled', 'idle'].includes(view.status);
    view = await (again ? call('quick', {}) : call('state'));
  }
}

// ---------- гонка ----------

function table(shell, first) {
  const token = screen(shell, 'mg-klondike', () => resign());
  shell.body.classList.add('mg-klive');
  const here = () => alive(shell, token, 'mg-klive');

  let view = first;
  let log = [];
  let history = [];
  let state = null;
  let accepted = first.accepted || 0;
  let startAt = Date.now() + (first.startsIn || 0);
  let deadline = startAt + (first.left || 0);
  let sending = false;
  let timer = null;
  let fails = 0;
  let over = false;
  const shown = {};

  /** Разложить стол по списку своих ходов: после перезагрузки или отказа сервера. */
  const replay = (mine = []) => {
    log = mine.slice();
    history = [];
    state = view.deal;
    log.forEach((m) => {
      if (m.from === 'undo') state = history.pop() ?? state;
      else {
        const next = apply(state, m);
        if (next) { history.push(state); state = next; }
      }
    });
  };

  if (view.status === 'playing') pay(shell, view);
  replay(view.mine);

  const score = el('div', 'kl-score');
  const side = (cls, level, name) => {
    const row = el('div', `kl-side ${cls}`);
    const img = el('img');
    img.src = catArt(level);
    img.alt = '';
    const bar = el('div', 'kl-bar');
    const fill = el('i');
    bar.append(fill);
    const points = el('b');
    row.append(img, el('span', '', name), bar, points);
    score.append(row);
    return (value) => {
      points.textContent = `${value}/${view.hp}`;
      fill.style.width = `${Math.min(100, (value / view.hp) * 100)}%`;
    };
  };
  const mine = side('me', shell.game.maxCatLevel || 1, 'Ты');
  const theirs = side('opp', view.opp.level, view.opp.name);
  const left = el('p', 'kl-count');

  const kick = () => {
    if (sending || over) return;
    clearTimeout(timer);
    timer = setTimeout(sync, 150);
  };

  /** Ход делаем сразу, сервер проверяет следом. */
  const play = (m) => {
    if (over || Date.now() < startAt) return false;
    if (m.from === 'undo') {
      if (!history.length) return false;
      state = history.pop();
    } else {
      const next = apply(state, m);
      if (!next) return false;
      history.push(state);
      state = next;
    }
    log.push(m);
    shell.haptic('light');
    board.render(state);
    kick();
    return true;
  };

  const board = createBoard(play, () => shell.toast('Этой карте пока некуда'));

  const phrases = () => {
    const veil = el('div', 'mg-veil');
    const box = el('div', 'mg-sheet');
    const grid = el('div', 'mg-phrases');
    DURAK_PHRASES.forEach((text, n) => {
      grid.append(button(text, text.length < 4 ? 'mg-emoji' : 'mg-blue', async () => {
        veil.remove();
        const next = await call('say', { id: view.id, phrase: n });
        if (here() && next?.status) accept(next);
      }));
    });
    box.append(el('h2', '', 'Что сказать?'), grid, button('Закрыть', '', () => veil.remove()));
    veil.append(box);
    shell.body.append(veil);
  };

  function resign() {
    if (over) return shell.home();
    sheet(shell, 'Сдаться?', 'Победа достанется сопернику, билет не вернётся.', [
      ['Играю дальше', 'mg-green', null],
      ['Сдаться', '', async () => {
        const next = await call('leave', { id: view.id });
        if (here()) accept(next);
      }]
    ]);
  }

  const bar = el('div', 'mg-actions');
  bar.append(
    button('Ход назад', 'mg-blue mg-big', () => play({ from: 'undo' })),
    button('Фразы', 'mg-blue mg-big', phrases),
    button('Сдаться', 'mg-big', () => resign())
  );

  const bubble = (who) => {
    const said = view.said?.[who];
    if (!said || shown[who] === said.seq) return;
    shown[who] = said.seq;
    shell.body.querySelector(`.mg-bubble.mg-${who}`)?.remove();
    const node = el('div', `mg-bubble mg-${who}`, DURAK_PHRASES[said.n]);
    shell.body.append(node);
    setTimeout(() => node.remove(), 3500);
  };

  const paint = () => {
    mine(view.damage.me);
    theirs(view.damage.opp);
    const now = Date.now();
    if (over) left.textContent = 'Гонка окончена';
    else if (fails >= 3) left.textContent = 'Нет связи, переподключаемся…';
    else if (now < startAt) left.textContent = `Начинаем через ${Math.ceil((startAt - now) / 1000)}…`;
    else left.textContent = view.opp.away ? `${time(deadline - now)} · соперник не на связи` : `Осталось ${time(deadline - now)}`;
  };

  const tick = () => {
    if (!here() || over) return;
    paint();
    setTimeout(tick, 250);
  };

  const leftover = (heading, text) => {
    over = true;
    sheet(shell, heading, text, [['В меню игр', 'mg-green', () => shell.home()]]);
  };

  const finish = async () => {
    over = true;
    clearTimeout(timer);
    paint();
    const done = view;
    const reasons = {
      win: { knockout: 'Твой удар решил гонку.', time: 'Время вышло: твой урон больше.', left: 'Связь с соперником пропала.', gave_up: 'Соперник сдался.' },
      lose: { knockout: 'Соперник добил первым.', time: 'Время вышло: у соперника урон больше.', left: 'Связь пропала слишком надолго.', gave_up: 'В другой раз повезёт.' },
      draw: { knockout: 'Добили одновременно.', time: 'Время вышло: урон равный.' }
    };
    const heading = { win: 'Победа!', lose: done.reason === 'gave_up' ? 'Ты сдался' : 'Соперник выиграл', draw: 'Ничья' }[done.outcome];
    let text = reasons[done.outcome]?.[done.reason] || '';
    if (done.outcome !== 'lose') {
      const res = await call('claim', { id: done.id });
      if (res?.ok && res.hollow) {
        refund(shell);
        text = `${text} Гонка почти не началась: приза нет, билет вернули.`;
      } else if (res?.ok) {
        // Приз начисляется, даже если игрок уже ушёл с экрана.
        text = `${text} ${shell.reward(res.outcome === 'win' ? PRIZES.klondike : PRIZES.klondikeDraw)}.`;
        if (res.outcome === 'win') {
          // Расклад тут не собран до конца — в турнир идут очки победы без надбавки за скорость.
          const points = cupWin();
          text = `${text} В турнир: +${points}.`;
          shell.track('minigame_win', { game: 'klondike', online: true, points });
          completeMissions('klondike');
          if (here()) await board.cascade();
        }
      } else if (!res) {
        // Гонку не закрываем: сервер отдаст приз при следующем заходе.
        if (here()) leftover(heading, 'Приз придёт, когда появится связь: загляни в «Косынку» ещё раз.');
        return;
      }
    }
    const paid = loadSession(PAID);
    if (paid?.id === done.id) saveSession(PAID, { ...paid, done: true });
    call('leave', { id: done.id });
    if (!here()) return;
    sheet(shell, heading, text, [
      ['Ещё гонку · 🎟 1', 'mg-green', () => startSearch(shell)],
      ['В меню игр', '', () => shell.home()]
    ]);
  };

  function accept(next) {
    if (over) return;
    if (!next) {
      fails += 1;
      return;
    }
    fails = 0;
    if (next.id !== view.id || !next.deal) {
      if (next.status === 'playing') return table(shell, next);
      if (next.status === 'cancelled' || (next.boot && next.boot !== view.boot)) {
        refund(shell);
        return leftover('Гонка прервалась', 'Никто не выиграл, билет вернули.');
      }
      if (next.status === 'idle') return leftover('Гонка закончилась', 'Связи не было слишком долго.');
      return;
    }
    view = next;
    accepted = view.accepted;
    if (next.refused === 'illegal' && next.mine) {
      replay(next.mine);
      board.render(state);
    }
    if (view.status === 'playing') deadline = Date.now() + view.startsIn + view.left;
    paint();
    bubble('opp');
    bubble('me');
    if (view.status === 'finished') finish();
  }

  async function sync() {
    if (!here() || over || sending) return;
    sending = true;
    const next = await call('move', { id: view.id, from: accepted, moves: log.slice(accepted, accepted + BATCH) });
    sending = false;
    if (!here()) return;
    accept(next);
    if (!over && here()) timer = setTimeout(sync, next && !next.refused && accepted < log.length ? 150 : SYNC_MS);
  }

  shell.body.append(score, left, board.root, bar);
  // Строка со временем должна занять место до раздачи, иначе стол дёрнется посреди неё.
  paint();
  board.start(state);
  if (view.status === 'finished') finish();
  else {
    tick();
    timer = setTimeout(sync, SYNC_MS);
  }
}
