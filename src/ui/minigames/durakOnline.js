/** Дурак с живым игроком: выбор соперника, поиск, приглашение друга и стол. Судит сервер. */
import './durakOnline.css';
import { el, button, cardBack, catArt, loadSession, saveSession } from './shell.js';
import { openDurak, face, feltNode, sortHand } from './durakView.js';
import { durakRequest } from '../../api/durak.js';
import { completeMissions } from '../../game/missions.js';
import { vault } from '../../game/Vault.js';
import { getPlatform } from '../../platform/index.js';
import { PRIZES } from '../../config/minigames.js';
import { DURAK_PHRASES, INVITE_PARAM, OFFER_BOT_FRIEND_MS, OFFER_BOT_MS, POLL_MS } from '../../config/durakOnline.js';
import { VK_APP_LINK } from '../../vk/VKBridge.js';
import { publicAsset } from '../../utils/publicAsset.js';

/** За что уже отдан билет: { id, boot, done }. */
const PAID = 'do';

/** Растёт при каждой смене экрана: опросы прошлого экрана замолкают. */
let run = 0;
/** Запросы идут по одному: «отмена» не должна обогнать опрос, который уже в пути. */
let queue = Promise.resolve();

const call = (path, body) => {
  const next = queue.then(() => durakRequest(path, body));
  queue = next.catch(() => {});
  return next;
};
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const alive = (shell, token) => token === run && shell.open && shell.body.classList.contains('mg-online');

/** Код приглашения из ссылки друга. Забирается один раз. */
export function takeDurakInvite() {
  const code = INVITE_PARAM.exec(window.location.hash || '')?.[1] || '';
  if (code) window.history.replaceState(null, '', window.location.pathname + window.location.search);
  return code;
}

function screen(shell, kind) {
  const token = ++run;
  shell.screen('Дурак', { cls: `mg-online mg-d${kind}` });
  shell.duel = { kind };
  return token;
}

/** «‹» из поиска отменяет поиск, из живой партии — сначала спрашивает. */
function guardBack(shell) {
  if (shell.duelGuard) return;
  shell.duelGuard = true;
  const plain = shell.back;
  shell.back = () => {
    const kind = shell.body.classList.contains('mg-online') ? shell.duel?.kind : '';
    if (kind === 'wait') return cancelWait(shell);
    if (kind === 'table' && shell.duel.resign) return shell.duel.resign();
    return plain();
  };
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

function picture(art, cls) {
  const img = el('img', cls);
  img.src = publicAsset(`assets/v2/${art}.webp`);
  img.alt = '';
  img.draggable = false;
  return img;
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

export function openDurakMenu(shell, invite = '') {
  guardBack(shell);
  const token = showMenu(shell);
  if (invite) join(shell, invite);
  else resume(shell, token);
}

function showMenu(shell) {
  const token = screen(shell, 'menu');
  const hero = el('div', 'mg-hero');
  const fan = el('div', 'mg-fan');
  [8, 17, 26, 35].forEach((card) => fan.append(face(card)));
  hero.append(picture('cat_9', 'mg-herocat'), fan, picture('cat_11', 'mg-herocat mg-flip'), el('h2', '', 'Подкидной дурак'));
  shell.body.append(hero);

  const tile = (art, title, hint, label, cls, tap) => {
    const node = el('section', 'mg-tile');
    const text = el('div');
    text.append(el('h2', '', title), el('p', '', hint));
    node.append(picture(art, 'mg-mark'), text, button(label, cls, tap));
    shell.body.append(node);
  };
  tile('cat_10', 'С живым игроком', 'Соперник из тех, кто сейчас в игре', 'Найти', 'mg-green', () => {
    if (hasTicket(shell)) search(shell);
  });
  if (getPlatform().id === 'vk') {
    tile('icon_clan', 'С другом', 'Отправь ссылку, и друг сядет за твой стол', 'Позвать', 'mg-blue', () => {
      if (hasTicket(shell)) host(shell);
    });
  }
  const saved = loadSession('d');
  const running = saved?.state && saved.state.winner === null;
  tile('cat_5', 'С ботом', running ? 'Партия не окончена' : 'Соперник всегда на месте', running ? 'Дальше' : 'Играть', 'mg-pink', () => {
    run += 1;
    openDurak(shell);
  });
  shell.body.append(el('p', 'mg-note', `Партия стоит 🎟 1 и списывается, только когда игра началась. Победа — монеты за ${PRIZES.durak.coinsMin} минут дохода.`));
  return token;
}

/** Партия, приглашение или приз, оставшиеся с прошлого раза. Меню не ждёт ответа. */
async function resume(shell, token) {
  const view = await call('state');
  if (!view || !alive(shell, token)) return;
  if (view.status === 'playing' || view.status === 'finished') table(shell, view);
  else if (view.status === 'waiting') host(shell);
  else if (view.status === 'pending') waiting(shell, 'quick', view);
  else if (view.status === 'searching') call('leave', {});
  else {
    const paid = loadSession(PAID);
    // Сервер перезапустился или оба пропали: партию никто не выиграл.
    if (paid && !paid.done && (view.status === 'cancelled' ? paid.id === view.id : paid.boot !== view.boot)) {
      refund(shell, paid);
      shell.toast('Партия прервалась, билет вернули');
    }
  }
}

function refund(shell, paid) {
  vault.addTickets(1);
  saveSession(PAID, { ...paid, done: true });
  shell.refreshWallet();
}

/** Билет уходит один раз на партию и только когда она началась. */
function pay(shell, view) {
  if (loadSession(PAID)?.id === view.id) return;
  vault.useTicket();
  saveSession(PAID, { id: view.id, boot: view.boot, done: false });
  shell.track('minigame_start', { game: 'durak', online: true });
  shell.refreshWallet();
}

async function cancelWait(shell) {
  const token = showMenu(shell);
  const view = await call('leave', {});
  // Партия успела начаться, пока шла отмена.
  if (view?.status === 'playing' && alive(shell, token)) table(shell, view);
}

async function toBot(shell) {
  const token = ++run;
  // Ждём отмену недолго: без связи бот должен открыться сразу.
  const view = await Promise.race([call('leave', {}), sleep(1200)]);
  if (token !== run || !shell.open) return;
  if (view?.status === 'playing') table(shell, view);
  else openDurak(shell);
}

function search(shell) {
  waiting(shell, 'quick');
}

function host(shell) {
  waiting(shell, 'room');
}

async function join(shell, code) {
  if (!vault.ticketsLeft()) {
    // Последний билет мог уйти как раз на эту партию: сперва проверим, не сидим ли уже за столом.
    const token = run;
    const seat = await call('state');
    if (!alive(shell, token)) return;
    if (seat?.status === 'playing') table(shell, seat);
    else hasTicket(shell);
    return;
  }
  const token = screen(shell, 'wait');
  shell.body.append(el('p', 'mg-wait', 'Садимся за стол друга…'));
  const view = await call('join', { code });
  if (!alive(shell, token)) return;
  if (view?.status === 'playing') table(shell, view);
  else if (view?.status === 'pending') waiting(shell, 'join', view);
  else if (view?.reason === 'own') host(shell);
  else {
    showMenu(shell);
    sheet(shell, view ? 'Приглашение уже не действует' : 'Сервер не отвечает', 'Можно найти другого соперника или сыграть с ботом.', [
      ['Найти соперника', 'mg-green', () => search(shell)],
      ['Играть с ботом', 'mg-pink', () => toBot(shell)],
      ['Закрыть', '', null]
    ]);
  }
}

/**
 * Ожидание соперника.
 * @param {'quick'|'room'|'join'} mode
 */
async function waiting(shell, mode, first) {
  const token = screen(shell, 'wait');
  const versus = el('div', 'mg-versus');
  versus.append(
    medal(shell.game.maxCatLevel || 1, 'Ты'),
    el('span', 'mg-vs', 'VS'),
    medal(0, mode === 'quick' ? 'Соперник' : 'Друг', 'mg-unknown')
  );
  const title = el('h2', 'mg-waithead', mode === 'quick' ? 'Ищем соперника…' : mode === 'room' ? 'Ждём друга' : 'Садимся за стол…');
  const clock = el('p', 'mg-clock', '0:00');
  const deck = el('div', 'mg-shuffle');
  deck.append(cardBack(), cardBack(), cardBack());
  const bar = el('div', 'mg-actions mg-waitbar');
  shell.body.append(versus, title, clock, deck);

  let code = '';
  if (mode === 'room') {
    shell.body.append(el('p', 'mg-note', 'Отправь другу приглашение. Игра начнётся, как только ссылку откроют.'));
    bar.append(button('Отправить приглашение', 'mg-green mg-big', async () => {
      if (!code) return;
      const res = await getPlatform().share(`${VK_APP_LINK}#durak=${code}`);
      if (res?.success) shell.toast('Приглашение отправлено');
    }));
  }
  bar.append(button('Отмена', 'mg-big', () => cancelWait(shell)));
  shell.body.append(bar);

  const started = Date.now();
  const enter = () => call(mode === 'room' ? 'room' : 'quick', {});
  let offered = false;
  let fails = 0;
  const clockTick = () => {
    if (!alive(shell, token)) return;
    const s = Math.floor((Date.now() - started) / 1000);
    clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (!offered && Date.now() - started >= (mode === 'room' ? OFFER_BOT_FRIEND_MS : OFFER_BOT_MS)) offer(mode === 'room' ? 'Друг пока не пришёл' : 'Пока никого нет',
      'Не будем ждать впустую: сыграй с ботом, приз тот же.');
    setTimeout(clockTick, 250);
  };
  const offer = (heading, text) => {
    offered = true;
    // «Подождать ещё» не отнимает выход к боту: кнопка остаётся на экране.
    bar.prepend(button('Играть с ботом · 🎟 1', 'mg-pink mg-big', () => toBot(shell)));
    sheet(shell, heading, text, [
      ['Играть с ботом · 🎟 1', 'mg-green', () => toBot(shell)],
      ['Подождать ещё', '', null]
    ]);
  };
  clockTick();

  let view = first !== undefined ? first : await enter();
  if (!alive(shell, token)) return;
  // Первый же запрос без ответа — не заставляем ждать.
  if (!view) offer('Сервер не отвечает', 'Сыграй пока с ботом, приз тот же.');

  while (alive(shell, token)) {
    fails = view ? 0 : fails + 1;
    if (fails === 3 && !offered) offer('Сервер не отвечает', 'Сыграй пока с ботом, приз тот же.');
    if (view?.status === 'playing') return table(shell, view);
    if (view?.status === 'pending') title.textContent = 'Соперник найден!';
    if (view?.status === 'waiting') code = view.code;
    if (view && ['cancelled', 'idle'].includes(view.status)) {
      if (mode === 'join') {
        showMenu(shell);
        return sheet(shell, 'Друг сейчас не в игре', 'Попроси его открыть «Дурака» и прислать новую ссылку.', [
          ['Играть с ботом', 'mg-green', () => toBot(shell)],
          ['Закрыть', '', null]
        ]);
      }
      title.textContent = mode === 'room' ? 'Ждём друга' : 'Ищем соперника…';
    }
    await sleep(POLL_MS);
    if (!alive(shell, token)) return;
    // Соперник не отозвался или сервер нас забыл — встаём в очередь заново.
    const again = mode !== 'join' && (!view || ['cancelled', 'idle'].includes(view.status));
    view = await (again ? enter() : call('state'));
  }
}

function table(shell, first) {
  const token = screen(shell, 'table');
  let view = first;
  let deadline = 0;
  let drawn = '';
  let busy = false;
  let fails = 0;
  let over = false;
  const shown = {};
  let status = null;
  let timer = null;

  pay(shell, view);

  const statusText = () => {
    if (fails >= 3) return 'Нет связи, переподключаемся…';
    if (view.status !== 'playing') return '';
    if (!view.myTurn) return view.opp.away ? 'Соперник не на связи…' : 'Ходит соперник…';
    if (!view.attacking) return 'Отбивайся';
    if (view.taking) return 'Соперник берёт: подкинь ещё или жми «Хватит»';
    return view.table.length ? 'Подкинь или «Бито»' : 'Твой ход';
  };

  const bubble = (who) => {
    const said = view.said?.[who];
    if (!said || shown[who] === said.seq) return;
    shown[who] = said.seq;
    shell.body.querySelector(`.mg-bubble.mg-${who}`)?.remove();
    const node = el('div', `mg-bubble mg-${who}`, DURAK_PHRASES[said.n]);
    shell.body.append(node);
    setTimeout(() => node.remove(), 3500);
  };

  const move = async (chosen, node) => {
    if (busy || over) return;
    busy = true;
    node?.classList.add('mg-sent');
    shell.haptic('light');
    const next = await call('move', { id: view.id, version: view.version, move: chosen });
    busy = false;
    node?.classList.remove('mg-sent');
    if (alive(shell, token)) accept(next);
  };

  const phrases = () => {
    const veil = el('div', 'mg-veil');
    const box = el('div', 'mg-sheet');
    const grid = el('div', 'mg-phrases');
    DURAK_PHRASES.forEach((text, n) => {
      grid.append(button(text, text.length < 4 ? 'mg-emoji' : 'mg-blue', async () => {
        veil.remove();
        const next = await call('say', { id: view.id, phrase: n });
        if (alive(shell, token) && next?.status) accept(next);
      }));
    });
    box.append(el('h2', '', 'Что сказать?'), grid, button('Закрыть', '', () => veil.remove()));
    veil.append(box);
    shell.body.append(veil);
  };

  const resign = () => {
    if (over) return shell.home();
    sheet(shell, 'Сдаться?', 'Победа достанется сопернику, билет не вернётся.', [
      ['Играю дальше', 'mg-green', null],
      ['Сдаться', '', async () => {
        const next = await call('leave', { id: view.id });
        if (alive(shell, token)) accept(next);
      }]
    ]);
  };
  shell.duel.resign = resign;

  const draw = () => {
    // Открытое окно с фразами или вопросом переживает ход соперника.
    const veil = shell.body.querySelector('.mg-veil');
    const bubbles = [...shell.body.querySelectorAll('.mg-bubble')];
    shell.body.replaceChildren();

    const plate = el('div', 'mg-plate');
    const avatar = el('img', 'mg-bot');
    avatar.src = catArt(view.opp.level);
    avatar.alt = '';
    const who = el('div', 'mg-who');
    who.append(el('b', '', view.opp.name), el('small', '', `Лучший кот: ${view.opp.level} уровень`));
    plate.append(avatar, who, el('span', 'mg-left', `Карт: ${view.opp.count}`));

    // Большая своя рука на низком экране важнее рубашек соперника: счёт его карт есть на табличке.
    const theirs = el('div', `mg-hand mg-bothand mg-theirs ${view.you.length > 10 ? 'mg-squeeze' : ''}`);
    for (let i = 0; i < Math.min(view.opp.count, 14); i++) theirs.append(cardBack(''));

    const meter = el('div', 'mg-timer');
    timer = { fill: el('i'), text: el('span') };
    meter.append(timer.fill, timer.text);

    status = el('p', 'mg-status', statusText());

    const hand = el('div', `mg-hand mg-myhand ${view.you.length > 6 ? 'mg-many' : ''}`);
    sortHand(view.you, view.trump).forEach((card) => {
      const node = face(card);
      const allowed = view.moves.find((m) => m.card === card);
      if (allowed) {
        node.classList.add('mg-can');
        node.addEventListener('click', () => move(allowed, node));
      } else if (view.myTurn) node.classList.add('mg-dim');
      hand.append(node);
    });

    const bar = el('div', 'mg-actions');
    const rest = view.moves.find((m) => m.card === undefined);
    if (rest) {
      const name = rest.type === 'take' ? 'Беру' : view.taking ? 'Хватит' : 'Бито';
      bar.append(button(name, 'mg-green mg-big', () => move(rest)));
    }
    if (!over) bar.append(button('Фразы', 'mg-blue mg-big', phrases), button('Сдаться', 'mg-big', resign));

    shell.body.append(plate, theirs, meter, feltNode(view), status, hand, bar, ...bubbles);
    if (veil) shell.body.append(veil);
    paintTimer();
  };

  function paintTimer() {
    if (!timer) return;
    const left = Math.max(0, deadline - Date.now());
    timer.fill.style.width = `${Math.min(100, (left / view.turnMs) * 100)}%`;
    timer.text.textContent = `${view.myTurn ? 'Твой ход' : 'Ход соперника'} · ${Math.ceil(left / 1000)} с`;
    timer.fill.parentNode.classList.toggle('mg-hurry', view.myTurn && left < 10000);
  }

  const tickClock = () => {
    if (!alive(shell, token) || over) return;
    paintTimer();
    setTimeout(tickClock, 250);
  };

  const leftover = (heading, text) => {
    over = true;
    sheet(shell, heading, text, [['В меню игр', 'mg-green', () => shell.home()]]);
  };

  const finish = async () => {
    over = true;
    const paid = loadSession(PAID);
    const reasons = {
      win: { cards: 'Соперник остался в дураках!', left: 'Соперник вышел из игры.', gave_up: 'Соперник сдался.', timeout: 'Соперник не сделал ход вовремя.' },
      lose: { cards: 'Дурак — это ты. Бывает.', left: 'Связь пропала слишком надолго.', gave_up: 'В другой раз повезёт.', timeout: 'Время на ход вышло два раза подряд.' },
      draw: { cards: 'Карты кончились у обоих.' }
    };
    const heading = { win: 'Победа!', lose: view.reason === 'gave_up' ? 'Ты сдался' : 'Соперник выиграл', draw: 'Ничья' }[view.outcome];
    let text = reasons[view.outcome]?.[view.reason] || '';
    draw();
    shell.body.querySelector('.mg-timer')?.remove();
    const mine = view;
    if (mine.outcome !== 'lose') {
      const res = await call('claim', { id: mine.id });
      if (res?.ok && res.hollow) {
        if (paid?.id === mine.id && !paid.done) refund(shell, paid);
        text = `${text} Партия почти не началась: приза нет, билет вернули.`;
      } else if (res?.ok) {
        // Приз начисляется, даже если игрок уже ушёл с экрана.
        text = `${text} ${shell.reward(res.outcome === 'win' ? PRIZES.durak : PRIZES.durakDraw)}`;
        if (res.outcome === 'win') {
          shell.track('minigame_win', { game: 'durak', online: true });
          completeMissions('durak');
        }
      } else if (!res) {
        // Партию не закрываем: сервер отдаст приз при следующем заходе.
        if (alive(shell, token)) leftover(heading, 'Приз придёт, когда появится связь: загляни в «Дурака» ещё раз.');
        return;
      }
    }
    if (paid) saveSession(PAID, { ...paid, done: true });
    call('leave', { id: mine.id });
    if (!alive(shell, token)) return;
    sheet(shell, heading, text, [
      [mine.friend ? 'Позвать ещё раз' : 'Ещё партию · 🎟 1', 'mg-green', () => { if (hasTicket(shell)) (mine.friend ? host : search)(shell); }],
      ['В меню игр', '', () => shell.home()]
    ]);
  };

  function accept(next) {
    if (over) return;
    if (!next) {
      fails += 1;
      if (status) status.textContent = statusText();
      return;
    }
    fails = 0;
    if (next.id !== view.id || !next.you) {
      if (next.status === 'playing') return table(shell, next);
      const paid = loadSession(PAID);
      if (next.status === 'cancelled' || next.boot !== view.boot) {
        if (paid && !paid.done) refund(shell, paid);
        return leftover('Партия прервалась', 'Никто не выиграл, билет вернули.');
      }
      if (next.status === 'idle') return leftover('Партия закончилась', 'Связи не было слишком долго.');
      return;
    }
    view = next;
    deadline = Date.now() + view.left;
    if (view.status === 'finished') return finish();
    const key = `${view.version}`;
    if (key !== drawn) {
      drawn = key;
      draw();
    } else status.textContent = statusText();
    bubble('opp');
    bubble('me');
  }

  accept(first);
  tickClock();
  (async () => {
    while (alive(shell, token) && !over) {
      await sleep(POLL_MS);
      if (!alive(shell, token) || over) return;
      const next = await call('state');
      if (alive(shell, token)) accept(next);
    }
  })();
}
