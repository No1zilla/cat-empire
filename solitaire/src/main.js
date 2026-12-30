import { BOT_PACES, botFreezeAt, botRecording, decode, encode, FREEZE_MS, MAX_BOOSTS, MAX_FREEZES, outcome, replayAt, rivalClock } from './duel.js';
import { GAMES } from './games/index.js';
import { courtName, courtUrl, cardFace, coin, DEFS, icon, logo } from './art.js';
import { Board } from './board.js';
import { banner, bolt, burst, clear, confetti, explode, pop } from './fx.js';
import { isMuted, play, toggleMute } from './sound.js';
import * as meta from './meta.js';
import * as social from './social.js';
import * as api from './api.js';
import { PACKS } from './packs.js';
import { mix } from './games/boosters.js';
import * as events from './events.js';
import * as care from './care.js';
import { chestArt, cupArt, expeditionScene, portrait } from './scene.js';
import * as battle from './battle.js';
import { explain, RULES, STEPS } from './coach.js';
import './style.css';

const $ = (sel) => document.querySelector(sel);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
// A community or chat where players can write; optional, the in-game form always works.
const SUPPORT_URL = import.meta.env.VITE_SUPPORT_URL;
// Offers are also shown by the dev server, so they can be checked outside VK.
const paid = social.inVk || import.meta.env.DEV;
const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

document.body.insertAdjacentHTML('afterbegin', DEFS);

const wallet = meta.load(localStorage);
const me = { name: 'Игрок' };
let online = null; // server profile, or null when playing offline
let friendIds = JSON.parse(localStorage.getItem('friends') ?? 'null');
let mode = GAMES[localStorage.getItem('mode')] ? localStorage.getItem('mode') : 'k';
let game = null;
let tourney = null;

const board = new Board($('#board'), (move) => act(move));

let backup = 0;
function persist() {
  meta.save(localStorage, wallet);
  clearTimeout(backup);
  if (online) backup = setTimeout(() => api.save(wallet), 3000);
  document.documentElement.dataset.table = wallet.table;
  document.documentElement.dataset.back = wallet.back;
  for (const el of document.querySelectorAll('[data-coins]')) el.textContent = wallet.coins;
}

function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  // Re-opening puts the toast above an open sheet in the top layer.
  try {
    el.hidePopover?.();
    el.showPopover?.();
  } catch {
    // Older webviews: the toast is still positioned on screen without the top layer.
  }
  el.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('on'), 2600);
}

function show(screen) {
  for (const id of ['home', 'table', 'result']) $(`#${id}`).hidden = id !== screen;
}

let sheetNumber = 0;
function sheet(title, html, bind) {
  sheetNumber += 1;
  const dialog = $('#sheet');
  dialog.onclick = null;
  dialog.innerHTML = `<form method="dialog"><button class="close" aria-label="Закрыть">×</button></form><h2>${title}</h2>${html}`;
  bind?.(dialog);
  if (!dialog.open) dialog.showModal();
}
const closeSheet = () => $('#sheet').close();
$('#sheet').addEventListener('click', (e) => e.target === e.currentTarget && closeSheet());

// Fetch the figures up front so no jack, queen or king pops in mid-deal.
for (const rank of [10, 11, 12]) for (let s = 0; s < 4; s++) new Image().src = courtUrl(courtName(rank, s));

/** The player's VK picture, or the first letter of the name. */
const avatar = (name, photo = me.photo) =>
  photo ? `<img class="ava" src="${esc(photo)}" alt="">` : `<span class="ava">${esc(name[0] ?? 'И')}</span>`;

const PIPS = ['♥', '♦', '♣', '♠'];
const PILE_RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

/** What the rival has sent home, pile by pile, so the race is something you can watch. */
function rivalPiles() {
  const { G, rival } = game;
  const box = $('#rival-piles');
  box.hidden = !rival || G.family === 'p';
  if (box.hidden) return;
  const places = G.family === 'k' ? PIPS.map((pip, i) => `<i class="${i < 2 ? 'red' : ''}" data-pile="${i}"><b></b>${pip}</i>`) : Array.from({ length: G.max }, (_, i) => `<i data-pile="${i}"><b></b>♠</i>`);
  box.innerHTML = `<span>${esc(rival.name)}<small>собирает</small></span><div>${places.join('')}</div>`;
}

function showRivalPiles(theirs) {
  const box = $('#rival-piles');
  if (box.hidden) return;
  const klondike = game.G.family === 'k';
  box.querySelectorAll('[data-pile]').forEach((el, i) => {
    const count = klondike ? theirs.f[i] : Number(i < theirs.score);
    if (el.dataset.count === String(count)) return;
    if (el.dataset.count !== undefined && count > Number(el.dataset.count)) {
      el.classList.remove('got');
      el.offsetWidth;
      el.classList.add('got');
    }
    el.dataset.count = count;
    el.classList.toggle('full', count > 0);
    el.querySelector('b').textContent = klondike ? (PILE_RANKS[count - 1] ?? '') : count ? '✓' : '';
  });
}

// ---------- home ----------

function home() {
  clearInterval(game?.timer);
  game = null;
  tourney = null;
  clear();
  const { payload, game: gameId, fight: called } = social.incoming();
  const challenge = Boolean(decode(payload) || gameId);
  const gift = meta.pendingGift(wallet, meta.dayNumber());
  const G = GAMES[mode];

  const open = wallet.games >= 3;
  events.roll(wallet, today(), week());
  const total = events.CHAPTERS.length * events.STEPS;
  const taken = Math.min(wallet.expedition.claimed, total - 1);
  const chapter = Math.floor(taken / events.STEPS);
  const goal = events.TRACK.find((node) => wallet.contest.points < node.at) ?? events.TRACK.at(-1);
  const daysLeft = 7 - ((today() + 3) % 7);
  const chest = wallet.tourneys % events.CHEST_EVERY;
  const ready = events.waiting(wallet, today(), week());
  const badge = (n) => (n ? `<em>${n}</em>` : '');

  $('#home').innerHTML = `
    <header class="profile">
      ${avatar(me.name)}
      <span class="who"><b>${esc(me.name)}</b><small>${meta.title(wallet.wins)}${wallet.streak > 1 ? ` · 🔥 ${wallet.streak}` : ''}</small></span>
      <button class="chip" data-act="shop">${coin()}<b data-coins>${wallet.coins}</b><i>+</i></button>
      <button class="round" data-act="help" aria-label="Помощь">?</button>
      <button class="round" data-act="mute" aria-label="Звук">${icon(isMuted() ? 'mute' : 'sound')}</button>
    </header>

    <button class="scene" data-act="${open ? 'expedition' : 'locked'}" aria-label="Экспедиция">
      ${expeditionScene({ chapter, step: wallet.expedition.claimed >= total ? events.STEPS : taken % events.STEPS, locked: !open, mark: esc(me.name[0] ?? '★') })}
      <span class="brand">${logo()}</span>
      <span class="place">${open ? `<small>Экспедиция · глава ${chapter + 1}</small><b>${events.CHAPTERS[chapter]}</b>` : `<small>Сыграно ${wallet.games} из 3</small><b>Экспедиция откроется после 3 партий</b>`}</span>
      ${open ? `<span class="energy">⚡ ${wallet.energy}</span>${badge(ready.expedition)}` : ''}
    </button>

    ${open ? `<div class="cards">
      <button class="card-tile contest" data-act="contest">
        <b>Конкурс недели</b>
        <small>⏱ ещё ${daysLeft} дн.</small>
        <span class="meter"><i style="scale:${Math.min(1, wallet.contest.points / goal.at)} 1"></i></span>
        <small>${wallet.contest.points} из ${goal.at} · приз ${reward(goal.free)}</small>
        ${badge(ready.contest)}
      </button>
      <button class="card-tile chest" data-act="tourney">
        <b>Сундук турниров</b>
        ${chestArt()}
        <span class="pips">${Array.from({ length: events.CHEST_EVERY }, (_, i) => `<i class="${i < chest ? 'on' : ''}"></i>`).join('')}</span>
        <small>${chest} из ${events.CHEST_EVERY}</small>
      </button>
    </div>` : ''}

    <div class="menu">
      ${challenge ? `<button class="big challenge" data-act="accept">${icon('swords')}<span><b>Тебе бросили вызов</b><small>Та же раздача, кто больше?</small></span></button>` : ''}
      ${called ? `<button class="big challenge" data-act="answer">${icon('swords')}<span><b>Тебя вызывают на поединок</b><small>Та же раздача, кто сильнее?</small></span></button>` : ''}
      <button class="play fight" data-act="fight">${portrait(nextRival().id)}<span><b>Поединок</b><small>косынка · ${wallet.beaten.length < battle.RIVALS.length ? `ждёт ${nextRival().short}` : 'все побеждены, реванш?'}</small></span></button>
      <div class="pair trio">
        <button class="big" data-act="duel"><span><b>Дуэль</b><small>на время</small></span></button>
        <button class="big" data-act="daily"><span><b>Раздача дня</b><small>одна на всех</small></span></button>
        <button class="big" data-act="solo"><span><b>Без спешки</b><small>просто пасьянс</small></span></button>
      </div>
    </div>

    <div class="modes">
      <div class="tabs" role="tablist">
        ${Object.values(GAMES).filter((g) => g.id === g.family).map((g) => `<button role="tab" aria-selected="${g.family === G.family}" data-mode="${lastOf(g.family)}">${g.title}</button>`).join('')}
      </div>
      ${variants(G)}
    </div>

    ${open ? `<div class="events">${eventButtons()}</div>` : ''}

    <nav class="dock">
      <button data-act="tourney">${icon('cup')}<span>Турнир</span></button>
      <button data-act="rating">${icon('friends')}<span>Друзья</span></button>
      <button data-act="gift" class="${gift ? 'ready' : ''}">${icon('gift')}<span>Подарок</span></button>
      <button data-act="shop">${icon('shop')}<span>Лавка</span></button>
    </nav>`;
  show('home');
}

/** The variant last picked inside a family, so switching tabs does not forget it. */
const lastOf = (family) => {
  const id = localStorage.getItem(`variant-${family}`);
  return GAMES[id]?.family === family ? id : family;
};

function variants(current) {
  const list = Object.values(GAMES).filter((g) => g.family === current.family);
  if (list.length < 2) return '';
  return `<div class="variants" role="tablist">${list.map((g) => `<button role="tab" aria-selected="${g.id === current.id}" data-mode="${g.id}">${g.variant}</button>`).join('')}</div>`;
}

$('#home').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-mode]');
  if (tab) {
    mode = tab.dataset.mode;
    localStorage.setItem('mode', mode);
    localStorage.setItem(`variant-${GAMES[mode].family}`, mode);
    play('tap');
    return home();
  }
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  play('tap');
  if (act === 'fight') return newcomer(rivalsSheet, 'k');
  if (act === 'answer') return newcomer(answerCall, 'k');
  if (['duel', 'daily', 'solo'].includes(act)) return newcomer({ duel, daily, solo }[act]);
  ({
    accept,
    help: helpSheet,
    locked: () => toast(`Сыграй ещё ${3 - wallet.games}, и экспедиция откроется`),
    tourney: tourneySheet,
    rating: ratingSheet,
    gift: giftSheet,
    shop: shopSheet,
    contest: contestSheet,
    tasks: tasksSheet,
    expedition: expeditionSheet,
    house: houseSheet,
    season: seasonSheet,
    blitz: blitzSheet,
    race: raceSheet,
    club: clubSheet,
    mute: () => {
      toggleMute();
      home();
    }
  })[act]();
});

// ---------- starting a game ----------

/** Dealing a winnable hand can take a moment; let the screen repaint first. */
let dealing = false;
async function prepare(build) {
  if (dealing) return;
  dealing = true;
  toast('Тасую…');
  try {
    await new Promise((resolve) => setTimeout(resolve, 30));
    start(await build());
  } finally {
    dealing = false;
  }
}

const randomSeed = () => Math.floor(Math.random() * 2 ** 32);

/** A server game is verified and can be sent as a short link; offline we deal locally. */
async function deal(kind, options = {}) {
  const G = GAMES[options.mode ?? mode];
  const local = options.seed !== undefined && !options.challengeId;
  const res = online && !local && (await api.newGame({ mode: G.id, kind, challengeId: options.challengeId, level: options.level }));
  if (res) return { mode: G.id, seed: res.seed, gameId: res.gameId };
  const today = meta.dayNumber();
  return { mode: G.id, seed: options.seed ?? G.seed(kind === 'daily' ? today * 1000 : randomSeed()), gameId: null };
}

const duel = () =>
  prepare(async () => {
    const found = online && (await api.opponent(mode));
    if (found) return { ...(await deal('duel', { challengeId: found.id, seed: found.seed })), rival: found, kind: 'duel' };
    const d = await deal('duel');
    return { ...d, rival: botRecording(d.mode, d.seed), kind: 'duel' };
  });

const daily = () =>
  prepare(async () => {
    const d = await deal('daily');
    return { ...d, rival: botRecording(d.mode, d.seed), kind: 'daily' };
  });

const solo = () => prepare(async () => ({ ...(await deal('solo')), rival: null, kind: 'solo' }));

const teach = () => prepare(async () => ({ ...(await deal('solo')), rival: null, kind: 'solo', coach: true }));

/** Someone who has never played a family is offered a lesson first, without a clock or a rival. */
function newcomer(then, id = mode) {
  const { family, title } = GAMES[id];
  if (localStorage.getItem(`learned-${family}`) || wallet.games >= 3) return then();
  sheet(
    `Впервые в игре «${title}»?`,
    '<p class="muted">Покажу ходы прямо на столе. Без таймера и соперника.</p><button class="big gold" data-teach>Покажи, как играть</button><button class="big" data-know>Я умею</button>',
    (d) => {
      d.querySelector('[data-teach]').onclick = () => {
        mode = id;
        teach();
      };
      d.querySelector('[data-know]').onclick = () => {
        localStorage.setItem(`learned-${family}`, '1');
        closeSheet();
        then();
      };
    }
  );
}

/** While the lesson runs, lights up the next move and says why. */
function guide() {
  if (!game.coach) return;
  const bar = $('#coach');
  const text = bar.querySelector('p');
  if (game.coach.left > 0) {
    game.coach.left -= 1;
    const move = game.G.hint(game.s);
    text.textContent = explain(game.G.family, move);
    if (move) board.hint(move, true);
  } else if (game.coach.left === 0) {
    game.coach.left = -1;
    text.textContent = 'Отлично! Дальше сам. Не знаешь ход — жми «Подсказка».';
    learned();
  } else {
    endCoach();
  }
}

function learned() {
  localStorage.setItem(`learned-${game.G.family}`, '1');
  api.track('tutorial');
}

function endCoach() {
  if (!game?.coach) return;
  if (game.coach.left >= 0) learned();
  game.coach = null;
  board.unhint();
  $('#coach').hidden = true;
}

async function accept() {
  const { payload, game: gameId } = social.incoming();
  const friend = gameId ? await api.recording(gameId) : decode(payload);
  if (!friend) return toast('Вызов не открылся');
  prepare(async () => ({
    ...(await deal('duel', { mode: friend.mode, seed: friend.seed, challengeId: friend.id })),
    rival: friend,
    kind: 'friend'
  }));
}

/** The unfinished solo table: a reload or a closed app must not throw it away. */
const SAVED = 'table';
const drop = () => localStorage.removeItem(SAVED);

function keep() {
  if (game.over || (game.kind !== 'solo' && game.kind !== 'rest')) return;
  const { G, seed, gameId, kind, s, history, moves, used } = game;
  const table = { mode: G.id, seed, gameId, kind, s, history: history.slice(-200), moves, events: game.events, used, at: Math.round(elapsed()) };
  try {
    localStorage.setItem(SAVED, JSON.stringify(table));
  } catch {
    // no room: the game goes on, it just will not survive a reload
  }
}

/** @returns {boolean} whether a saved table was put back. */
function resume() {
  const { payload, game: gameId, fight: called } = social.incoming();
  if (payload || gameId || called) return false;
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(SAVED));
  } catch {
    drop();
  }
  if (!saved?.moves?.length || !GAMES[saved.mode]) return false;
  mode = saved.mode;
  start({ mode: saved.mode, seed: saved.seed, gameId: saved.gameId, rival: null, kind: saved.kind, saved });
  toast('Продолжаем партию');
  return true;
}

/** The match is decided, the cards are still on the table: finishing them is for the joy of it. */
function playOn({ G, seed, s, history, moves, events: log, used }) {
  mode = G.id;
  start({ mode: G.id, seed, gameId: null, rival: null, kind: 'rest', saved: { s, history, moves, events: log, used, at: 0 } });
}

const moreButton = (table) => (table.G.score(table.s) < table.G.max ? '<button class="big" data-more>Доиграть расклад</button>' : '');

const GOALS = {
  k: 'Цель: все карты наверх, по мастям, от туза до короля.',
  s: 'Цель: собрать 8 рядов одной масти от короля до туза.',
  p: 'Цель: снять все карты с пиков. Бери на ранг выше или ниже открытой внизу.'
};

const noMoves = (s) => (game.G.stuck ? game.G.stuck(s) : !game.G.hint(s));

function stuckSheet() {
  const table = game;
  sheet('Ходов больше нет', '<p>Отмени ход и попробуй иначе или возьми новую раздачу.</p><button class="big gold" data-back>Отменить ход</button><button class="big" data-new>Новая раздача</button>', (d) => {
    d.querySelector('[data-back]').onclick = () => {
      closeSheet();
      undo();
    };
    d.querySelector('[data-new]').onclick = () => {
      closeSheet();
      mode = table.G.id;
      drop();
      solo();
    };
  });
}

function start({ mode: id, seed, gameId, rival, kind, coach, foe, ghost, saved }) {
  clearInterval(game?.timer);
  const G = GAMES[id];
  game = {
    G,
    seed,
    gameId,
    rival,
    kind,
    s: G.deal(seed),
    history: [],
    events: [],
    moves: [],
    freezes: [],
    used: { joker: 0, shuffle: 0 },
    // A bot freezes the player once; beginners get three quiet games first.
    hitAt: rival?.bot && wallet.games >= 3 ? botFreezeAt(seed, G.roundMs) : null,
    iced: false,
    combo: 0,
    lastHome: 0,
    startedAt: performance.now(),
    over: false,
    auto: false,
    coach: coach ? { left: STEPS } : null,
    fight: foe ? battle.fresh(foe) : null,
    ghost: ghost ? { ...ghost, mark: { home: 0, open: 0 }, mine: [], seen: 0 } : null,
    last: performance.now(),
    timer: setInterval(tick, 200)
  };
  if (saved) {
    const { s, history, moves, used, at } = saved;
    Object.assign(game, { s, history, moves, used, events: saved.events, startedAt: performance.now() - at });
  } else {
    drop();
  }
  closeSheet();
  $('#toast').classList.remove('on');
  show('table');
  $('#table').classList.toggle('solo', !rival && !foe && !ghost);
  $('#table').classList.toggle('versus', Boolean(foe || ghost));
  $('#rival-name').textContent = rival?.name ?? '';
  $('#rival-ava').textContent = rival ? (rival.bot ? '🤖' : (rival.name[0] ?? '?')) : '';
  $('#my-ava').innerHTML = me.photo ? `<img src="${esc(me.photo)}" alt="">` : esc(me.name[0] ?? 'Я');
  play('deal');
  clear();
  $('#board').classList.remove('iced');
  // Shown before the deal, so the table is measured with the lesson bar in place.
  $('#coach').hidden = !coach;
  $('#goal').hidden = Boolean(coach);
  $('#goal').textContent = foe ? 'Цель: здоровье соперника до нуля. Бьют открытые карты и карты наверх.'
    : ghost ? `Цель: первым нанести ${battle.FIGHT_HP} урона. Бьют открытые карты и карты наверх.`
    : GOALS[G.family];
  rivalPiles();
  setFoe();
  board.start(G, game.s);
  refreshTools();
  keep();
  tick();
  guide();
}

// ---------- «Поединок» ----------

const nextRival = () => battle.RIVALS.find((r) => !wallet.beaten.includes(r.id)) ?? battle.RIVALS.at(-1);

function rivalsSheet() {
  const open = battle.RIVALS.indexOf(nextRival());
  sheet(
    'Поединок',
    `<p class="muted">Открытая карта бьёт соперника, карта в дом бьёт вдвое.</p>
    <button class="rival-card" data-human ${online ? '' : 'disabled'}><span class="person">${icon('friends')}</span><span><b>С живым игроком</b><small>${online ? `Та же раздача против записи чужой партии. Кто первым нанесёт ${battle.FIGHT_HP} урона` : 'Заработает, когда подключим сервер'}</small></span></button>
    <p class="muted"><b>Победа, когда у соперника кончится здоровье.</b> Карта в дом бьёт на 2, открытая карта на 1. Победил — доложи расклад до конца: ещё +50 монет.</p>
    <p class="muted">Эти трое компьютерные. Замахиваются — успей сделать новый ход: отобьёшь приём и ударишь вдвое сильнее.</p>
    ${battle.RIVALS.map(
      (r, i) => `<button class="rival-card" data-foe="${r.id}" ${i > open && !wallet.beaten.includes(r.id) ? 'disabled' : ''}>
        ${portrait(r.id)}<span><b>${r.name}${wallet.beaten.includes(r.id) ? ' ✓' : ''}</b><small>${i > open ? `Сначала обыграй: ${battle.RIVALS[i - 1].short}` : r.trick}</small></span></button>`
    ).join('')}`,
    (d) => {
      d.querySelectorAll('[data-foe]').forEach((button) => {
        button.onclick = () => fight(button.dataset.foe);
      });
      d.querySelector('[data-human]').onclick = fightPlayer;
    }
  );
}

/** Dealt on the device: the server referee scores races, not fights. */
function fight(id) {
  const foe = battle.RIVALS.find((r) => r.id === id);
  prepare(async () => ({ mode: 'k', seed: GAMES.k.seed(randomSeed()), gameId: null, rival: null, kind: 'battle', foe }));
}

const letter = (name) => `<b class="letter">${esc(name[0] ?? '?')}</b>`;

/** A person is fought through the recording of their game on the same deal. */
function fightGhost(ghost) {
  prepare(async () => ({ ...(await deal('battle', { mode: 'k', challengeId: ghost.id, seed: ghost.seed })), rival: null, kind: 'battle', ghost }));
}

async function fightPlayer() {
  const ghost = await api.fighter(friendIds);
  if (!ghost) return toast('Соперника пока нет. Сыграй дуэль: твоя партия станет соперником для других.');
  fightGhost(ghost);
}

/** Opened by a friend's link. */
async function answerCall() {
  const ghost = await api.fighterById(social.incoming().fight);
  if (!ghost) return toast('Вызов не открылся');
  // Answered once: the invitation should not stay on the home screen.
  history.replaceState(null, '', location.pathname + location.search);
  fightGhost(ghost);
}

function say(line, mood = '') {
  $('#foe p').textContent = line;
  $('#foe').dataset.mood = mood;
}

function setFoe() {
  const { fight: b, ghost: g } = game;
  $('#foe').hidden = !b && !g;
  $('#foe .windup').hidden = Boolean(g);
  $('#board').classList.remove('chatter', 'smoke', 'sway', 'ko');
  $('#claim').hidden = true;
  if (!b && !g) return;
  const face = b ? portrait(b.rival.id) : letter(g.name);
  $('#foe .face').innerHTML = face;
  $('#rival-ava').innerHTML = face;
  $('#rival-name').textContent = b ? b.rival.short : g.name;
  $('#rival').classList.remove('frozen');
  say(b ? b.rival.say.intro : `${g.friend ? 'Это твой друг. ' : ''}Идёт запись партии на этой же раздаче. ${battle.FIGHT_HP} урона решают.`);
}

/** Coins for laying out the whole table after the fight is already won. */
const CLEAN_BONUS = 50;

const laidOut = () => game.G.score(game.s) === game.G.max;

/**
 * The rival is beaten, the table stays: the player finishes the layout for the joy of it, or takes
 * the win as it is.
 */
function knockout() {
  game.won = true;
  game.iced = false;
  // Banked at once, so closing the app now does not lose the fight.
  if (game.fight) game.prize = bank('win');
  play('win');
  confetti();
  social.haptic('heavy');
  $('#board').classList.remove('iced', 'chatter', 'smoke', 'sway');
  game.wonAt = performance.now();
  $('#board').classList.add('ko');
  say(`${game.fight ? game.fight.rival.say.lose : 'Победа за тобой.'} Доложи всё: +${CLEAN_BONUS} монет.`, 'hurt');
  $('#foe .windup').hidden = true;
  $('#claim').hidden = false;
  $('#clock').classList.remove('low');
  document.querySelector('.combo')?.remove();
  const current = game;
  // Just after the last bolt has landed.
  setTimeout(() => {
    if (game !== current) return;
    const at = faceCentre();
    explode(at.x, at.y);
    play('home', 30);
    $('#table').classList.add('quake');
    setTimeout(() => $('#table').classList.remove('quake'), 500);
  }, 520);
  $('#goal').textContent = 'Победа твоя. Доложи все карты наверх, по мастям.';
}

function fightTick() {
  if (game.won) {
    if (laidOut()) finish('win');
    return;
  }
  const b = game.fight;
  const now = performance.now();
  // The rival waits while a window is open or the game is in the background.
  const paused = $('#sheet').open || document.hidden;
  const dt = paused ? 0 : Math.min(1000, now - game.last);
  game.last = now;
  const event = battle.advance(b, dt);
  if (event === 'swing') {
    say(b.rival.say.swing, 'swing');
    play('freeze');
    social.haptic();
  }
  if (event === 'hit') suffer();

  $('#my-score').textContent = '♥'.repeat(Math.max(0, b.hearts));
  $('#my-bar').style.scale = `${b.hearts / battle.HEARTS} 1`;
  $('#rival-score').textContent = b.hp;
  $('#rival-bar').style.scale = `${b.hp / b.rival.hp} 1`;
  const swinging = b.swing !== null;
  const left = swinging ? b.swing : b.next;
  $('#clock').textContent = Math.ceil(left / 1000);
  $('#clock').classList.toggle('low', swinging);
  $('#foe .windup i').style.scale = `${left / (swinging ? b.rival.warn : b.rival.every)} 1`;
  $('#foe .windup span').textContent = swinging ? 'Замах! Открой карту или отправь в дом' : 'До замаха';

  const result = battle.verdict(b, laidOut());
  if (result === 'win' && !laidOut()) return knockout();
  if (result) finish(result);
}

const shake = (element) => {
  element.classList.remove('shake');
  element.offsetWidth;
  element.classList.add('shake');
};

const faceCentre = () => {
  const box = $('#foe .face').getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** The card that did the damage: the one just sent home, else the one just turned face up. */
function striker(previous, next) {
  const home = next.f.find((pile, i) => pile.length > previous.f[i].length)?.at(-1);
  if (home !== undefined) return home;
  const i = next.t.findIndex((column, k) => column.down.length < previous.t[k].down.length);
  return i < 0 ? undefined : next.t[i].up[0];
}

/** A blow from the card to the rival's face: the face shakes and the number flies off it. */
function hurtFace(damage, card, heavy) {
  const current = game;
  // Let the card arrive first, then throw from it.
  setTimeout(() => {
    if (game !== current) return;
    const to = faceCentre();
    bolt(board.centre(card), to, heavy, () => {
      if (game !== current) return;
      pop(to.x, to.y, `−${damage}`);
      shake($('#foe .face'));
    });
  }, 120);
}

function strikeGhost(at, card) {
  const g = game.ghost;
  const points = battle.gain(g.mark, battle.measure(game.s));
  if (!points) return;
  g.mine.push([at, points]);
  if (game.won) return;
  say(`Твой удар: ${points}`, 'hurt');
  hurtFace(points, card);
}

function ghostTick() {
  const g = game.ghost;
  const now = elapsed();
  if (game.won) {
    $('#clock').textContent = clock(Math.max(0, game.G.roundMs - now));
    if (laidOut() || now >= game.G.roundMs) finish('win');
    return;
  }
  const theirs = battle.dealt(g.list, now);
  if (theirs > g.seen) {
    say(`${g.name} бьёт: ${theirs - g.seen}`, 'swing');
    g.seen = theirs;
    social.haptic();
    shake($('.side:not(.them)'));
  }
  for (const [score, bar, taken] of [['#my-score', '#my-bar', theirs], ['#rival-score', '#rival-bar', battle.dealt(g.mine, now)]]) {
    const left = Math.max(0, battle.FIGHT_HP - taken);
    $(score).textContent = `♥${left}`;
    $(bar).style.scale = `${left / battle.FIGHT_HP} 1`;
  }
  const left = Math.max(0, game.G.roundMs - now);
  $('#clock').textContent = clock(left);
  $('#clock').classList.toggle('low', left < 30000);
  const result = battle.bout({ mine: g.mine, theirs: g.list, elapsed: now, theirEnd: g.end, round: game.G.roundMs });
  if (result === 'win' && !laidOut() && now < game.G.roundMs) return knockout();
  if (result) finish(result);
}

/** The player's blow: called after every move. */
function land(card) {
  if (game.won) return;
  const blow = battle.strike(game.fight, battle.measure(game.s));
  if (!blow) return;
  say(blow.counter ? game.fight.rival.say.counter : game.fight.rival.say.hurt, 'hurt');
  hurtFace(blow.damage, card, blow.counter);
}

/** A trick that got through: it costs a heart and gets in the way for a few seconds. Cards stay put. */
function suffer() {
  const { rival } = game.fight;
  say(rival.say.hit, 'hit');
  play('no');
  social.haptic('heavy');
  if (meta.shielded(wallet)) {
    game.fight.hearts += 1;
    return toast('🛡 Щит отбил приём');
  }
  const trick = { zina: 'chatter', arkady: 'smoke', captain: 'sway' }[rival.id];
  const table = $('#board');
  const current = game;
  table.classList.add(trick);
  if (trick === 'chatter') current.iced = true;
  setTimeout(() => {
    if (game !== current) return;
    current.iced = false;
    table.classList.remove(trick);
  }, rival.lasts);
}

const BOUNTY = { zina: 60, arkady: 120, captain: 200 };

/** What the coins of a result are made of. @returns {Array<[string, number]>} */
function receipt(result, total, stake = false) {
  if (result !== 'win') return [[result === 'draw' ? 'Ничья' : 'За игру', total]];
  const base = stake ? 40 : 20;
  const streak = Math.min(wallet.streak - 1, 5) * 5;
  const lines = [['Победа', base]];
  if (streak > 0) lines.push([`Серия побед: ${wallet.streak}`, streak]);
  if (total > base + streak) lines.push(['Билет ×2', total - base - streak]);
  return lines;
}

function tally(lines, note = '') {
  const sum = lines.reduce((all, [, coins]) => all + coins, 0);
  const rows = lines.length < 2 ? '' : `<ul class="tally">${lines.map(([label, coins], i) => `<li style="--i:${i}"><span>${label}</span><b>+${coins}</b></li>`).join('')}</ul>`;
  return `${rows}<p class="reward">${coin()} +<span data-total>${sum}</span>${note}</p>`;
}

/** Runs the total up as the lines appear. */
function countUp() {
  const total = $('#result [data-total]');
  const rows = [...document.querySelectorAll('#result .tally b')];
  if (!total || !rows.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let shown = 0;
  total.textContent = shown;
  rows.forEach((row, i) =>
    setTimeout(() => {
      if (!total.isConnected) return;
      shown += Number(row.textContent);
      total.textContent = shown;
      play('coin');
    }, 350 + i * 420)
  );
}

/** Books a fight against a computer rival. @returns {{coins:number, first:boolean}} */
function bank(result) {
  const { rival } = game.fight;
  let coins = meta.record(wallet, result);
  const first = result === 'win' && !wallet.beaten.includes(rival.id);
  if (first) {
    wallet.beaten = [...wallet.beaten, rival.id];
    wallet.coins += BOUNTY[rival.id];
    coins += BOUNTY[rival.id];
  }
  persist();
  return { coins, first };
}

/** @returns {number} coins paid for a fully laid out table. */
function cleanBonus(result) {
  if (result !== 'win' || !laidOut()) return 0;
  wallet.coins += CLEAN_BONUS;
  return CLEAN_BONUS;
}

async function finishFight(result) {
  const current = game;
  const { rival, hp } = current.fight;
  endCoach();
  const { coins, first } = current.prize ?? bank(result);
  const clean = cleanBonus(result);
  events.track(wallet, { win: result === 'win', duel: true, family: 'k', score: current.G.score(current.s), max: current.G.max, freezes: 0, kings: 0 }, today(), week());
  persist();
  api.track('game');

  await new Promise((resolve) => setTimeout(resolve, 450));
  if (game !== current) return;
  play(result === 'win' ? 'win' : 'lose');
  if (clean) await board.cascade();
  if (game !== current) return;
  if (result === 'win') confetti();
  const following = battle.RIVALS[battle.RIVALS.indexOf(rival) + 1];

  $('#result').className = `screen ${result}`;
  $('#result').innerHTML = `
    <div class="rays"></div>
    <h1>${clean ? 'Чистая победа!' : result === 'win' ? 'Победа!' : 'Поражение'}</h1>
    <span class="face big-face">${portrait(rival.id)}</span>
    <div class="panel">
      <p><b>${rival.name}</b></p>
      <p>«${result === 'win' ? rival.say.lose : rival.say.win}»</p>
      ${result === 'lose' ? `<p class="muted">Сопернику оставалось ${hp} из ${rival.hp}</p>` : ''}
      ${tally([
        ...receipt(result, coins - (first ? BOUNTY[rival.id] : 0)),
        ...(first ? [['Первая победа', BOUNTY[rival.id]]] : []),
        ...(clean ? [['Весь расклад', clean]] : [])
      ])}
    </div>
    <div class="menu">
      ${result === 'win' && following ? `<button class="big gold" data-foe="${following.id}">Дальше: ${following.name}</button>` : `<button class="big gold" data-foe="${rival.id}">Реванш</button>`}
      ${moreButton(current)}
      <button class="ghost-btn" data-home>В меню</button>
    </div>`;
  show('result');
  countUp();
  $('#result').onclick = async (e) => {
    if (e.target.closest('[data-more]')) return playOn(current);
    const foe = e.target.closest('[data-foe]')?.dataset.foe;
    const leaving = e.target.closest('[data-home]');
    if (!foe && !leaving) return;
    await between();
    if (leaving) return home();
    fight(foe);
  };
}

async function finishGhost(local, gaveUp) {
  const current = game;
  const g = current.ghost;
  const endAt = Math.round(elapsed());
  endCoach();
  const verified = current.gameId && (await api.finishGame(current.gameId, { moves: current.moves, endAt, gaveUp }));
  const result = verified?.result ?? local;
  const coins = meta.record(wallet, result);
  const clean = cleanBonus(result);
  events.track(wallet, { win: result === 'win', duel: true, family: 'k', score: current.G.score(current.s), max: current.G.max, freezes: 0, kings: 0 }, today(), week());
  persist();
  api.track('game');

  await new Promise((resolve) => setTimeout(resolve, 350));
  if (game !== current) return;
  play(result === 'win' ? 'win' : 'lose');
  if (clean) await board.cascade();
  if (game !== current) return;
  if (result === 'win') confetti();

  const damage = verified?.damage ?? battle.dealt(g.mine, endAt);
  const bar = (name, value, cls) =>
    `<div class="score ${cls}"><span>${esc(name)}</span><div class="track"><i style="scale:${Math.min(1, value / battle.FIGHT_HP)} 1"></i></div><b>${value}</b></div>`;
  // Both sides can show a full 40: then the seconds between the two last blows explain the result.
  const [my, their] = [battle.knockout(g.mine), battle.knockout(g.list)];
  const gap = Math.max(my, their) <= endAt && result !== 'draw' ? (Math.abs(my - their) / 1000).toFixed(1).replace('.', ',') : null;
  // Only a game that did enough can be fought by somebody else.
  const sendable = verified && damage >= battle.MIN_FIGHTER;

  $('#result').className = `screen ${result}`;
  $('#result').innerHTML = `
    <div class="rays"></div>
    <h1>${clean ? 'Чистая победа!' : { win: 'Победа!', lose: 'Поражение', draw: 'Ничья' }[result]}</h1>
    <span class="face big-face">${letter(g.name)}</span>
    <div class="panel">
      <p class="muted">Нанесено урона</p>
      ${bar(me.name, damage, 'me')}
      ${bar(g.name, verified?.theirs ?? battle.dealt(g.list, endAt), 'them')}
      ${gap ? `<p class="muted">${result === 'win' ? 'Твой последний удар был раньше' : 'Соперник добил раньше'} на ${gap} с</p>` : ''}
      ${tally([...receipt(result, coins), ...(clean ? [['Весь расклад', clean]] : [])])}
      ${verified?.rating !== undefined ? `<p class="muted">Рейтинг ${verified.rating}</p>` : ''}
    </div>
    <div class="menu">
      <button class="big gold" data-next>Следующий соперник</button>
      ${sendable ? `<button class="big" data-send>${icon('swords')}<span><b>Вызвать друга на поединок</b></span></button>` : ''}
      ${moreButton(current)}
      <button class="ghost-btn" data-home>В меню</button>
    </div>`;
  show('result');
  countUp();
  $('#result').onclick = async (e) => {
    if (e.target.closest('[data-more]')) return playOn(current);
    if (e.target.closest('[data-send]')) {
      const how = await social.share(social.link(`f=${current.gameId}`));
      return toast({ shared: 'Вызов отправлен', copied: 'Ссылка скопирована', failed: 'Не получилось отправить' }[how]);
    }
    const next = e.target.closest('[data-next]');
    if (!next && !e.target.closest('[data-home]')) return;
    await between();
    if (next) fightPlayer();
    else home();
  };
}

// ---------- playing ----------

const elapsed = () => performance.now() - game.startedAt;

function refreshTools() {
  $('#undo').disabled = !game.history.length;
  $('#hint em').textContent = wallet.hint || '+';
  $('#freeze').hidden = !game.rival;
  $('#new').hidden = Boolean(game.rival || game.fight || game.ghost);
  $('#stat-moves').textContent = game.moves.length;
  $('#freeze em').textContent = wallet.freeze || '+';
  $('#joker em').textContent = wallet.joker || '+';
  $('#shuffle em').textContent = wallet.shuffle || '+';
  // Klondike with nothing face down is already won: offer to finish it.
  const open = game.G.family === 'k' && game.s.t.every((c) => !c.down.length);
  $('#auto').hidden = !(open && !game.auto && game.G.score(game.s) < 52);
  // The boosts have nothing left to help with, and seven buttons do not fit a phone.
  $('#joker').hidden = $('#shuffle').hidden = open;
}

function tick() {
  if (!game || game.over) return;
  const now = elapsed();
  const { G, rival } = game;
  const mine = G.score(game.s);
  if (game.fight) return fightTick();
  if (game.ghost) return ghostTick();
  $('#my-score').textContent = mine;
  $('#my-bar').style.scale = `${mine / G.max} 1`;

  if (!rival) {
    $('#stat-time').textContent = clock(now);
    $('#stat-score').textContent = mine;
    if (mine === G.max) finish('win');
    return;
  }

  const theirClock = rivalClock(now, game.freezes);
  const replay = replayAt(rival.events, theirClock);
  const theirs = replay.score;
  showRivalPiles(replay);
  const left = Math.max(0, G.roundMs - now);
  $('#clock').textContent = clock(left);
  $('#clock').classList.toggle('low', left < 30000);
  $('#rival-score').textContent = theirs;
  $('#rival-bar').style.scale = `${theirs / G.max} 1`;
  const frozen = game.freezes.some((at) => now - at < FREEZE_MS);
  $('#rival').classList.toggle('frozen', frozen);
  $('#freeze').disabled = frozen;
  if (game.hitAt !== null && now >= game.hitAt) {
    game.hitAt = null;
    if (meta.shielded(wallet)) toast('🛡 Щит отбил заморозку');
    else {
      game.iced = true;
      $('#board').classList.add('iced');
      play('freeze');
      toast('❄️ Бот заморозил тебя на 20 секунд');
      const current = game;
      setTimeout(() => {
        current.iced = false;
        if (game === current) $('#board').classList.remove('iced');
      }, FREEZE_MS);
    }
  }
  const result = outcome({ mine, theirs, elapsed: now, max: G.max, round: G.roundMs });
  if (result) finish(result);
}

/** Applies a move from the player. @returns {boolean} whether it was legal. */
function act(move) {
  if (!game || game.over || game.iced) return false;
  const next = game.G.apply(game.s, move);
  if (!next) {
    if (move.from === 'd' && game.G.family === 's' && game.s.stock.length) toast('Сначала займи пустые столбцы');
    play('no');
    return false;
  }
  game.history.push(game.s);
  commit(move, next);
  return true;
}

function commit(move, next) {
  const at = Math.round(elapsed());
  const previous = game.s;
  const changes = game.G.events(previous, next);
  game.events.push(...changes.map((c) => ({ at, ...c })));
  game.moves.push([at, move]);
  game.s = next;
  board.render(next);
  refreshTools();
  if (game.fight) land(striker(previous, next));
  if (game.ghost) strikeGhost(at, striker(previous, next));
  feedback(move, previous, next, changes.filter((c) => c.d > 0).length);
  tick();
  if (!game.over) guide();
  keep();
  if (game.over || game.auto || !noMoves(next)) return;
  if (game.kind === 'solo' || game.kind === 'rest') stuckSheet();
  else toast(game.won ? 'Ходов больше нет. Забирай победу.' : 'Ходов больше нет. Отмени ход или сдайся.');
}

function feedback(move, previous, next, gained) {
  const score = game.G.score(next);
  if (!gained) {
    play(move.from === 'd' ? 'draw' : 'move');
    if (move.from === 'd') game.combo = 0;
    return;
  }
  const now = performance.now();
  game.combo = now - game.lastHome < 5000 ? game.combo + 1 : 1;
  game.lastHome = now;
  play('home', game.G.family === 's' ? score * 3 : game.combo + Math.floor(score / 5));
  social.haptic();
  const id =
    game.G.family === 'k' ? next.f.find((p, i) => p.length > previous.f[i].length)?.at(-1)
    : game.G.family === 's' ? next.done.at(-1)?.at(-1)
    : next.waste.at(-1);
  // Wait for the card to arrive before the sparks.
  setTimeout(() => {
    const p = board.centre(id);
    burst(p.x, p.y);
    // While «Победа!» is up it has the table to itself; runs are shouted again after it.
    if (!game || game.auto || performance.now() - game.wonAt < 2500) return;
    if (game.combo === 2) pop(p.x, p.y, '×2');
    if (game.combo >= 3) {
      const table = $('#board').getBoundingClientRect();
      banner(`Серия ×${game.combo}!`, table.top + table.height * 0.62);
    }
  }, 230);
}

/** Buttons are dead once the game is decided or while it is finishing itself. */
const busy = () => !game || game.over || game.auto || game.iced;

function undo() {
  if (busy()) return;
  const previous = game.history.pop();
  if (previous) commit({ from: 'undo' }, previous);
}

function hint() {
  if (busy()) return;
  if (!wallet.hint) return offer('hint', 'Подсказки закончились');
  const move = game.G.hint(game.s);
  if (!move) return toast('Ходов не видно. Отмени пару ходов.');
  wallet.hint -= 1;
  persist();
  refreshTools();
  board.hint(move);
}

/** Joker or shuffle: one tap, one charge, replayed by the server like any move. */
function boost(kind) {
  if (busy()) return;
  if (game.used[kind] >= MAX_BOOSTS) return toast('Не больше трёх за партию');
  if (!wallet[kind]) return offer(kind, kind === 'joker' ? 'Джокеры закончились' : 'Перетасовки закончились');
  const next = kind === 'joker' ? game.G.joker(game.s) : mix(game.s, game.seed + game.used.shuffle + 1);
  if (!next) return toast('Здесь это не поможет');
  game.used[kind] += 1;
  wallet[kind] -= 1;
  persist();
  game.history.push(game.s);
  commit({ from: kind }, next);
}

function freeze() {
  if (busy()) return;
  if (game.freezes.length >= MAX_FREEZES) return toast('Не больше трёх заморозок за партию');
  if (!wallet.freeze) return offer('freeze', 'Заморозки закончились');
  wallet.freeze -= 1;
  persist();
  const at = Math.round(elapsed());
  game.freezes.push(at);
  game.moves.push([at, { from: 'freeze' }]);
  play('freeze');
  social.haptic('heavy');
  refreshTools();
  tick();
}

async function autoFinish() {
  const current = game;
  const path = current.G.solve(current.s);
  if (!path) return toast('Сначала разверни все карты');
  current.auto = true;
  refreshTools();
  for (const move of path) {
    if (game !== current || current.over) return;
    act(move);
    await new Promise((resolve) => setTimeout(resolve, 90));
  }
}

const packLabel = (id) => `<span><b>${PACKS[id].title} · ${votes(PACKS[id].price)}</b><small>${contents(PACKS[id])}</small></span>`;

/** One way to spend voices, so every attempt is counted. @returns {Promise<boolean>} bought */
async function purchase(id) {
  api.track('buy_try');
  if (!social.inVk) {
    toast('Покупки работают внутри ВК');
    return false;
  }
  if (!(await social.order(id))) return false;
  // VK tells the server about the payment on its own; the goods may land a moment later.
  const had = () => JSON.stringify([wallet.grants, wallet.perks]);
  const before = had();
  for (let attempt = 0; attempt < 4 && had() === before; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500));
    await sync();
  }
  if (had() === before) toast('Оплата прошла. Покупка появится, как только ВК её подтвердит.');
  else play('coin');
  return true;
}

/** A rewarded ad, within the daily limit. @returns {Promise<boolean>} watched to the end */
async function watchAd() {
  if (care.adsLeft(wallet, today()) <= 0) return false;
  if (!(await social.rewardedAd())) {
    toast('Реклама сейчас недоступна');
    return false;
  }
  care.useAd(wallet, today());
  api.track('ad');
  persist();
  return true;
}
const canWatch = () => social.inVk && care.adsLeft(wallet, today()) > 0;

/** What the player needs, at the moment they need it. */
function offer(item, title) {
  const goods = meta.SHOP.find((i) => i.id === item);
  const bundle = wallet.perks.bought.includes('starter') ? 'jack' : 'starter';
  sheet(
    title,
    `<button class="big gold" data-buy>${goods.title} за ${goods.price} ${coin()}</button>
     ${paid ? `<button class="big" data-bundle>${packLabel(bundle)}</button>` : ''}
     ${canWatch() ? `<button class="big" data-ad>Одну за рекламу (осталось ${care.adsLeft(wallet, today())})</button>` : ''}
     <button class="ghost-btn" data-shop>Вся лавка</button>
     <p class="muted">У тебя ${wallet.coins} монет</p>`,
    (d) => {
      const done = () => {
        closeSheet();
        if (game) refreshTools();
      };
      d.querySelector('[data-buy]').onclick = () => {
        const res = meta.buy(wallet, item);
        if (res === 'poor') return toast('Не хватает монет');
        persist();
        play('coin');
        done();
      };
      d.querySelector('[data-shop]').onclick = shopSheet;
      d.querySelector('[data-bundle]')?.addEventListener('click', async () => (await purchase(bundle)) && done());
      d.querySelector('[data-ad]')?.addEventListener('click', async () => {
        if (!(await watchAd())) return;
        meta.add(wallet, { [item]: 1 });
        persist();
        done();
      });
    }
  );
}

/** A started solo game is not thrown away by one stray tap. */
function leaveSolo(then) {
  if (!game.moves.length) return then();
  sheet('Бросить партию?', '<button class="big" data-yes>Да</button><button class="big gold" data-no>Играю дальше</button>', (d) => {
    d.querySelector('[data-yes]').onclick = () => {
      closeSheet();
      drop();
      then();
    };
    d.querySelector('[data-no]').onclick = closeSheet;
  });
}

function askGiveUp() {
  if (!game || game.over) return;
  // Already won: leaving the table takes the win.
  if (game.won) return finish('win');
  if (!game.rival && !game.fight && !game.ghost) return leaveSolo(home);
  sheet('Сдаться?', '<p>Засчитается как поражение.</p><button class="big" data-yes>Сдаюсь</button><button class="big gold" data-no>Играю дальше</button>', (d) => {
    d.querySelector('[data-yes]').onclick = () => {
      closeSheet();
      if (game && !game.over) finish('lose', true);
    };
    d.querySelector('[data-no]').onclick = closeSheet;
  });
}

// ---------- result ----------

/** A table played out after its match: nothing to count, only the cards flying home. */
async function finishRest() {
  const current = game;
  play('win');
  await board.cascade();
  if (game !== current) return;
  confetti();
  $('#result').className = 'screen win';
  $('#result').innerHTML = '<div class="rays"></div><h1>Расклад собран!</h1><div class="menu"><button class="big gold" data-home>В меню</button></div>';
  show('result');
  $('#result').onclick = (e) => {
    if (e.target.closest('[data-home]')) home();
  };
}

async function finish(local, gaveUp = false) {
  const current = game;
  current.over = true;
  clearInterval(current.timer);
  closeSheet();
  if (current.kind === 'solo' || current.kind === 'rest') drop();
  if (current.kind === 'rest') return finishRest();
  if (current.fight) return finishFight(local);
  if (current.ghost) return finishGhost(local, gaveUp);
  const { G, rival } = current;
  const endAt = Math.round(elapsed());
  const mine = G.score(current.s);
  const theirs = rival ? replayAt(rival.events, rivalClock(endAt, current.freezes)).score : null;

  const verified = current.gameId && (await api.finishGame(current.gameId, { moves: current.moves, endAt, gaveUp }));
  const result = verified?.result ?? local;
  const streakBefore = wallet.streak;
  const coins = meta.record(wallet, result, { stake: current.kind === 'tourney' });
  endCoach();
  api.track('game');
  const lost = result === 'lose' ? streakBefore : 0;
  const card = care.nextCard(wallet, {
    lost,
    inVk: social.inVk,
    paid,
    notifications: social.notificationsOn() || wallet.seen.remindOn,
    favorite: social.isFavorite()
  });
  if (card && card !== 'streak') wallet.seen[card] = true;
  const progress = events.track(
    wallet,
    { win: result === 'win', duel: Boolean(rival), family: G.family, score: mine, max: G.max, freezes: current.freezes.length, kings: Math.max(0, kingsSeen(G, current.s) - kingsSeen(G, G.deal(current.seed))) },
    today(),
    week()
  );
  persist();

  await new Promise((resolve) => setTimeout(resolve, 350));
  if (game !== current) return;
  play(result === 'win' ? 'win' : 'lose');
  // The cascade is the reward for clearing the board, not for merely scoring more than the rival.
  if (result === 'win' && G.score(current.s) === G.max) await board.cascade();
  if (game !== current) return;
  if (result === 'win') confetti();
  social.haptic('heavy');

  const bar = (name, score, cls) =>
    `<div class="score ${cls}"><span>${esc(name)}</span><div class="track"><i style="scale:${score / G.max} 1"></i></div><b>${score}</b></div>`;
  const next = current.kind === 'tourney' ? tourneyAdvance(result) : null;

  $('#result').className = `screen ${result}`;
  $('#result').innerHTML = `
    <div class="rays"></div>
    <h1>${{ win: 'Победа!', lose: 'Поражение', draw: 'Ничья' }[result]}</h1>
    <div class="panel">
      ${bar(me.name, verified?.score ?? mine, 'me')}
      ${rival ? bar(rival.name, theirs, 'them') : `<p>Время ${clock(endAt)}</p>`}
      ${tally(receipt(result, coins, current.kind === 'tourney'), wallet.streak > 1 ? ` · 🔥 серия ${wallet.streak}` : '')}
      ${progress.points ? `<p class="muted">Конкурс +${progress.points} · 🍃 +${progress.leaves}${progress.energy ? ` · ⚡ +${progress.energy}` : ''}</p>` : ''}
      ${next ? `<p>${next.text}</p>` : ''}
      ${verified?.rating !== undefined ? `<p class="muted">Рейтинг ${verified.rating}</p>` : ''}
    </div>
    ${card ? suggestion(card, lost) : ''}
    <div class="menu">
      ${next?.more ? '<button class="big gold" data-act="round">Следующий раунд</button>' : ''}
      ${canWatch() ? `<button class="big" data-act="double">Ещё +${coins} ${coin()} за рекламу</button>` : ''}
      <button class="big ${next?.more ? '' : 'gold'}" data-act="send">${icon('swords')}<span><b>Бросить вызов другу</b></span></button>
      ${current.kind === 'tourney' ? '' : '<button class="big" data-act="again">Ещё раз эту раздачу</button>'}
      ${social.inVk && result === 'win' ? '<button class="big" data-act="wall">Похвастаться на стене</button>' : ''}
      ${moreButton(current)}
      <button class="ghost-btn" data-act="home">В меню</button>
    </div>`;
  show('result');
  countUp();

  const challengeUrl = () =>
    social.link(
      verified && current.gameId
        ? `g=${current.gameId}`
        : `c=${encode({ mode: G.id, seed: current.seed, name: me.name, events: current.events })}`
    );

  $('#result').onclick = async (e) => {
    if (e.target.closest('[data-more]')) return playOn(current);
    const answer = e.target.closest('[data-card]')?.dataset.card;
    if (answer) {
      const box = e.target.closest('.offer-card');
      if (answer === 'no' || (await accepted(card, lost))) box.remove();
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'double') {
      const button = e.target.closest('[data-act]');
      button.disabled = true;
      if (!(await watchAd())) {
        button.disabled = false;
        return;
      }
      wallet.coins += coins;
      persist();
      play('coin');
      button.remove();
    }
    if (act === 'home' || act === 'again') await between();
    if (act === 'home') home();
    if (act === 'round') tourneyRound();
    if (act === 'again') {
      start({ mode: G.id, seed: current.seed, gameId: null, rival: rival ?? null, kind: current.kind });
    }
    if (act === 'send') {
      const how = await social.share(challengeUrl());
      toast({ shared: 'Вызов отправлен', copied: 'Ссылка скопирована', failed: 'Не получилось отправить' }[how]);
    }
    if (act === 'wall') social.wallPost(`${G.title}: собрано ${mine}. Обыграешь меня?`, challengeUrl());
  };
}

/** A full-screen ad after every third game: not for newcomers or for those who paid to remove it. */
async function between() {
  if (care.showAd(wallet)) await social.interstitialAd();
}

/** The one thing offered on a result screen, always with a way to say no. */
function suggestion(card, lost) {
  const [title, note, yes] = {
    streak: [`Спасти серию из ${lost} побед?`, wallet.saves ? `Защит серии: ${wallet.saves}` : 'Три защиты серии', wallet.saves ? 'Спасти серию' : `Купить за ${votes(PACKS.saves3.price)}`],
    remind: ['Напомнить о подарке и новой раздаче?', 'Не чаще раза в два дня. Выключается в «Помощи».', 'Напоминай'],
    starter: [PACKS.starter.title, contents(PACKS.starter), `Взять за ${votes(PACKS.starter.price)}`],
    favorite: ['Добавить игру в избранное?', 'Чтобы не искать её в следующий раз.', 'Добавить'],
    noads: ['Играть без рекламы', 'Один раз и навсегда.', `Убрать за ${votes(PACKS.noads.price)}`]
  }[card];
  return `<div class="offer-card"><b>${title}</b><small>${note}</small><button class="big gold" data-card="yes">${yes}</button><button class="ghost-btn" data-card="no">Нет, спасибо</button></div>`;
}

async function turnReminders(on) {
  if (on && !(await social.allowNotifications())) return false;
  wallet.seen.remindOn = on;
  persist();
  api.remind(on);
  if (on) api.track('remind');
  return true;
}

/** @returns {Promise<boolean>} whether the card has done its job */
async function accepted(card, lost) {
  if (card === 'streak') {
    if (!wallet.saves && !(await purchase('saves3'))) return false;
    if (!care.saveStreak(wallet, lost)) return false;
    persist();
    toast(`Серия из ${lost} побед сохранена`);
    return true;
  }
  if (card === 'remind') return turnReminders(true);
  if (card === 'favorite') {
    if (!(await social.addToFavorites())) return false;
    api.track('favorite');
    return true;
  }
  return purchase(card);
}

// ---------- help and support ----------

function helpSheet() {
  const G = GAMES[mode];
  sheet(
    'Помощь',
    `<h3>Как играть: ${G.title}</h3><ul class="rules">${RULES[G.family].map((rule) => `<li>${rule}</li>`).join('')}</ul>
     <button class="big gold" data-teach>Показать на столе</button>
     ${social.inVk ? `<button class="big" data-remind>Напоминания: ${wallet.seen.remindOn ? 'включены' : 'выключены'}</button>` : ''}
     <h3>Написать разработчику</h3>
     <textarea class="field" maxlength="1000" placeholder="Что не так или чего не хватает?" aria-label="Сообщение разработчику"></textarea>
     <button class="big" data-send>Отправить</button>
     ${SUPPORT_URL ? `<a class="big" href="${esc(SUPPORT_URL)}" target="_blank" rel="noopener">Написать во ВКонтакте</a>` : ''}`,
    (d) => {
      d.querySelector('[data-teach]').onclick = teach;
      d.querySelector('[data-remind]')?.addEventListener('click', async () => {
        if (await turnReminders(!wallet.seen.remindOn)) helpSheet();
      });
      d.querySelector('[data-send]').onclick = async (e) => {
        const field = d.querySelector('textarea');
        const text = field.value.trim();
        if (text.length < 5) return toast('Напиши чуть подробнее');
        e.target.disabled = true;
        const sent = await api.support(text);
        e.target.disabled = false;
        if (!sent) return toast('Не отправилось. Попробуй позже.');
        field.value = '';
        toast('Отправлено, спасибо!');
      };
    }
  );
}

// ---------- tournament: eight players, three knockout rounds ----------

const ROUNDS = ['Четвертьфинал', 'Полуфинал', 'Финал'];
const ENTRY = 50;
const PRIZES = [0, 0, 100, 350];

function tourneySheet() {
  sheet(
    'Турнир на 8',
    `<p>Три раунда на вылет. Проиграл — выбыл.</p>
     <ul class="list"><li><span>Победитель</span><b>${PRIZES[3]} ${coin()}</b></li><li><span>Финалист</span><b>${PRIZES[2]} ${coin()}</b></li></ul>
     <p class="muted">Свободные места занимают боты, они подписаны.</p>
     <p>🎁 Сундук: ${wallet.tourneys % events.CHEST_EVERY} из ${events.CHEST_EVERY} турниров</p>
     <button class="big gold" data-go>${meta.freeEntry(wallet) ? 'Играть без взноса' : `Играть за ${ENTRY} ${coin()}`}</button>`,
    (d) => {
      d.querySelector('[data-go]').onclick = () => {
        if (tourney) return; // a second tap while the cards are being dealt
        if (!meta.freeEntry(wallet)) {
          if (wallet.coins < ENTRY) return toast('Не хватает монет');
          wallet.coins -= ENTRY;
        }
        persist();
        tourney = { round: 0, mode };
        tourneyRound();
      };
    }
  );
}

function tourneyRound() {
  const { round, mode: id } = tourney;
  prepare(async () => {
    const found = online && (await api.opponent(id));
    const d = await deal('duel', { mode: id, challengeId: found?.id, seed: found?.seed, level: round });
    const rival = found ?? botRecording(d.mode, d.seed, BOT_PACES[round], `Бот ${[5, 3, 2][round]}`);
    toast(`${ROUNDS[round]} · против ${rival.name}`);
    return { ...d, rival, kind: 'tourney' };
  });
}

function tourneyAdvance(result) {
  const { round } = tourney;
  if (result === 'win' && round < 2) {
    tourney.round += 1;
    return { more: true, text: `Дальше — ${ROUNDS[tourney.round].toLowerCase()}` };
  }
  const prize = PRIZES[result === 'win' ? 3 : round];
  wallet.coins += prize;
  const chest = events.tourneyDone(wallet);
  persist();
  tourney = null;
  const extra = chest ? `<br>🎁 Сундук за ${events.CHEST_EVERY} турниров: ${reward(chest)}` : '';
  if (result === 'win') return { text: `🏆 Кубок твой: +${prize}${extra}` };
  return { text: (prize ? `Выбыл в финале: +${prize}` : 'Ты выбыл из турнира') + extra };
}

// ---------- events ----------

const today = () => meta.dayNumber();
const week = () => events.weekOf(Date.now());
/** An amount and its picture stay on one line. */
const whole = (text) => text.replace(' ', '\u00a0').replace(/^(\D+)(?=\d)/u, '$1\u2060');
const reward = (g) =>
  [g.coins && `${g.coins} ${coin()}`, g.leaves && `🍃${g.leaves}`, g.joker && `🃏${g.joker}`, g.shuffle && `🔀${g.shuffle}`, g.freeze && `❄️${g.freeze}`, g.hint && `💡${g.hint}`, g.shield && `🛡${g.shield}ч`, g.energy && `⚡${g.energy}`]
    .filter(Boolean)
    .map(whole)
    .join(' ');

function eventButtons() {
  const ready = events.waiting(wallet, today(), week());
  return [['season', '⛈', 'Сезон'], ['blitz', '⚡', 'Блиц'], ['race', '🦆', 'Гонка'], ['tasks', '📋', 'Задания'], ['house', '🏡', 'Дом'], ['club', '🛡', 'Клуб']]
    .map(([act, emoji, name]) => `<button class="ev-${act}" data-act="${act}" aria-label="${name}"><i>${emoji}</i><span>${name}</span>${ready[act] ? `<em>${ready[act]}</em>` : ''}</button>`)
    .join('');
}

/** Claims, then redraws the sheet and the badges behind it. */
function claimed(given, redraw) {
  if (!given) return;
  persist();
  play('coin');
  home();
  redraw();
}

/** Kings in sight: turned up, sent home or lifted off the table. */
function kingsSeen(G, s) {
  if (G.family === 'p') return s.waste.filter((c) => c % 13 === 12).length;
  if (G.family === 's') return s.done.length + s.t.flatMap((c) => c.up).filter((c) => c % 13 === 12).length;
  return [...s.f.flat(), ...s.t.flatMap((c) => c.up), ...s.waste].filter((c) => c % 13 === 12).length;
}

/** Two rows of rewards by points: free for all, the second for whoever holds the key. */
function ladder({ title, nodes, state, key, lock, buy, claim, redraw, note }) {
  const cell = (i, row) => {
    const done = state[row].includes(i);
    const open = state.points >= nodes[i].at && (row === 'free' || key) && !done;
    return `<button data-claim="${i}:${row}" class="${row}" ${open ? '' : 'disabled'}>${done ? '✓' : reward(nodes[i][row])}${row === 'paid' && !key ? ' 🔒' : ''}</button>`;
  };
  sheet(
    title,
    `<p>Очки: <b>${state.points}</b> · ${note}</p>
     ${key ? `<p class="muted">${lock} активен: оба ряда открыты.</p>` : `<button class="big gold" data-key>${lock} · ${votes(PACKS[buy].price)}</button>`}
     <ol class="list track-list">${nodes.map((n, i) => `<li class="${state.points >= n.at ? 'mine' : ''}"><i>${n.at}</i>${cell(i, 'free')}${cell(i, 'paid')}</li>`).join('')}</ol>`,
    (d) => {
      d.onclick = async (e) => {
        const hit = e.target.closest('[data-claim]')?.dataset.claim;
        if (hit) {
          const [i, row] = hit.split(':');
          claimed(claim(Number(i), row), redraw);
        }
        if (e.target.closest('[data-key]') && (await purchase(buy))) redraw();
      };
    }
  );
}

function contestSheet() {
  events.roll(wallet, today(), week());
  ladder({
    title: 'Конкурс недели',
    nodes: events.TRACK,
    state: wallet.contest,
    key: events.hasTicket(wallet, week()),
    lock: 'Билет',
    buy: 'ticket',
    claim: (i, row) => events.claimTrack(wallet, i, row, week()),
    redraw: contestSheet,
    note: `до конца ${7 - ((today() + 3) % 7)} дн.`
  });
}

function seasonSheet() {
  events.roll(wallet, today(), week());
  const now = new Date();
  ladder({
    title: 'Сезон гроз',
    nodes: events.SEASON,
    state: wallet.season,
    key: meta.hasPass(wallet),
    lock: 'Билет на 30 дней',
    buy: 'pass',
    claim: (i, row) => events.claimSeason(wallet, i, row, events.monthOf(Date.now())),
    redraw: seasonSheet,
    note: `до конца ${new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1} дн.`
  });
}

function blitzSheet() {
  events.roll(wallet, today(), week());
  const { slot, count, claimed: taken } = wallet.blitz;
  const b = events.blitzOf(slot);
  const minutes = Math.ceil((events.BLITZ_MS - (Date.now() % events.BLITZ_MS)) / 60000);
  sheet(
    b.title,
    `<p>${b.what}: <b>${count}</b></p><p class="muted">Осталось ${Math.floor(minutes / 60)} ч ${minutes % 60} мин</p>
     <ul class="list offers">${b.goals.map((g, i) => `<li><span><b>${Math.min(count, g)} из ${g}</b><small>${reward(events.BLITZ_PRIZES[i])}</small></span><button data-blitz="${i}" ${count >= g && !taken.includes(i) ? '' : 'disabled'}>${taken.includes(i) ? '✓' : 'Забрать'}</button></li>`).join('')}</ul>`,
    (d) => {
      d.onclick = (e) => {
        const i = e.target.closest('[data-blitz]')?.dataset.blitz;
        if (i !== undefined) claimed(events.claimBlitz(wallet, Number(i), slot), blitzSheet);
      };
    }
  );
}

function raceSheet() {
  events.roll(wallet, today(), week());
  const day = wallet.race.day;
  const rows = events
    .standings(wallet, day)
    .map((r, i) => `<li class="${r.me ? 'mine' : ''}"><i>${i + 1}</i><span>${r.name}<small class="lane"><u style="width:${(r.km / events.RACE_GOAL) * 100}%"></u></small></span><b>${r.km} км</b></li>`);
  const ready = wallet.race.km >= events.RACE_GOAL && !wallet.race.claimed;
  sheet(
    'Гонка уточек',
    `<p class="muted">До ${events.RACE_GOAL} км за сутки. Победа: 5 км, партия: 1 км.</p><ol class="list top">${rows.join('')}</ol>
     <p class="muted">Призы: ${events.RACE_PRIZES.map((p, i) => `${i + 1} место ${reward(p)}`).join(' · ')}</p>
     <button class="big gold" data-finish ${ready ? '' : 'disabled'}>${wallet.race.claimed ? 'Приз получен' : ready ? 'Забрать приз' : 'Доплыви до финиша'}</button>`,
    (d) => {
      d.querySelector('[data-finish]').onclick = () => claimed(events.claimRace(wallet, day), raceSheet);
    }
  );
}

async function clubSheet(data) {
  if (!data) sheet('Клуб', '<p class="muted">Загружаю…</p>');
  const mine = sheetNumber;
  const info = data ?? (online && (await api.clubs()));
  if (!$('#sheet').open || mine !== sheetNumber) return;
  if (!info) return sheet('Клуб', '<p class="muted">Клубы работают, когда доступен сервер.</p>');
  const own = info.mine
    ? `<p><b>${esc(info.mine.name)}</b> · ${info.mine.place} место</p>
       <ol class="list top">${info.mine.members.map((m, i) => `<li class="${m.me ? 'mine' : ''}"><i>${i + 1}</i><span>${esc(m.name)}</span><b>${m.points}</b></li>`).join('')}</ol>
       <button class="ghost-btn" data-leave>Выйти из клуба</button>`
    : `<p class="muted">Очки всех участников складываются. Три лучших клуба недели получают призы.</p>
       <input class="field" maxlength="24" placeholder="Название нового клуба" aria-label="Название клуба"><button class="big gold" data-create>Создать клуб</button>`;
  const top = info.top.length
    ? `<h3>Клубы недели</h3><ol class="list">${info.top.map((c, i) => `<li><i>${i + 1}</i><span>${esc(c.name)} <small>${c.size} чел.</small></span><b>${c.points}</b>${info.mine ? '' : `<button data-join="${c.id}">Вступить</button>`}</li>`).join('')}</ol>`
    : '';
  sheet('Клуб', own + top, (d) => {
    d.onclick = async (e) => {
      const join = e.target.closest('[data-join]')?.dataset.join;
      let options = null;
      if (join) options = { id: Number(join) };
      if (e.target.closest('[data-leave]')) options = {};
      if (e.target.closest('[data-create]')) {
        const name = d.querySelector('.field').value.trim();
        if (name.length < 3) return toast('Название от трёх букв');
        options = { name };
      }
      if (!options) return;
      const res = await api.joinClub(options);
      if (!res) return toast('Не получилось');
      clubSheet(res);
    };
  });
}

function tasksSheet() {
  events.roll(wallet, today(), week());
  const rows = events.tasksFor(today()).map((t) => {
    const done = wallet.tasks.done[t.id] ?? 0;
    const taken = wallet.tasks.claimed.includes(t.id);
    return `<li><span><b>${t.title}</b><small>${done} из ${t.need} · ${reward(t.give)}</small></span><button data-task="${t.id}" ${!taken && done >= t.need ? '' : 'disabled'}>${taken ? '✓' : 'Забрать'}</button></li>`;
  });
  const hours = 24 - new Date().getHours();
  sheet('Задания дня', `<p class="muted">Новые через ${hours} ч.</p><ul class="list offers">${rows.join('')}</ul>`, (d) => {
    d.onclick = (e) => {
      const id = e.target.closest('[data-task]')?.dataset.task;
      if (id) claimed(events.claimTask(wallet, id, today()), tasksSheet);
    };
  });
}

function expeditionSheet() {
  const { claimed: taken } = wallet.expedition;
  const total = events.CHAPTERS.length * events.STEPS;
  const chapter = Math.min(events.CHAPTERS.length - 1, Math.floor(taken / events.STEPS));
  const first = chapter * events.STEPS;
  const nodes = Array.from({ length: events.STEPS }, (_, k) => {
    const step = first + k;
    const state = step < taken ? 'done' : step === taken ? 'now' : '';
    return `<li class="${state}"><small>Шаг ${k + 1}</small><b>${reward(events.stepReward(step))}</b></li>`;
  });
  events.refill(wallet);
  const ready = taken < total && wallet.energy >= events.STEP_COST;
  sheet(
    'Экспедиция',
    `<p>⚡ <b>${wallet.energy}</b> энергии</p><p>Глава ${chapter + 1} из ${events.CHAPTERS.length}: <b>${events.CHAPTERS[chapter]}</b></p>
     <p class="muted">Шаг стоит ${events.STEP_COST} энергии. Она лежит под королями и капает по 1 в час.</p>
     <ol class="days">${nodes.join('')}</ol>
     <button class="big gold" data-step ${ready ? '' : 'disabled'}>${taken >= total ? 'Маршрут пройден' : ready ? `Сделать шаг · ⚡${events.STEP_COST}` : 'Нужна энергия'}</button>
     <button class="ghost-btn" data-more>Купить энергию</button>`,
    (d) => {
      d.querySelector('[data-more]').onclick = () => offer('energy', 'Энергия');
      d.querySelector('[data-step]').onclick = () => claimed(events.claimStep(wallet), expeditionSheet);
    }
  );
}

function houseSheet() {
  const scene = events.HOUSE.map((h) => `<i class="${wallet.house.includes(h.id) ? '' : 'empty'}">${h.emoji}</i>`).join('');
  const rows = events.HOUSE.filter((h) => !wallet.house.includes(h.id)).map(
    (h) => `<li><i class="swatch">${h.emoji}</i><span>${h.title}</span><button data-build="${h.id}">🍃 ${h.price}</button></li>`
  );
  sheet(
    'Твой двор',
    `<div class="yard">${scene}</div><p class="balance">🍃 ${wallet.leaves}</p><p class="muted">Листья дают за партии и есть в наборах.</p>
     <ul class="list">${rows.join('') || '<li><span>Всё построено</span></li>'}</ul>`,
    (d) => {
      d.onclick = (e) => {
        const id = e.target.closest('[data-build]')?.dataset.build;
        if (!id) return;
        const res = events.build(wallet, id);
        if (res === 'poor') return toast('Не хватает листьев');
        claimed(res, houseSheet);
      };
    }
  );
}

// ---------- sheets ----------

function giftSheet() {
  const day = meta.dayNumber();
  const gift = meta.pendingGift(wallet, day);
  const current = gift ? gift.step : wallet.gift.step - 1;
  const label = (g) => [g.coins && `${g.coins} ${coin()}`, g.freeze && `❄️${g.freeze}`, g.hint && `💡${g.hint}`].filter(Boolean).join('<br>');
  sheet(
    'Подарок дня',
    `<ol class="days">${meta.DAILY.map((g, i) => `<li class="${i < current || (i === current && !gift) ? 'done' : i === current ? 'now' : ''}"><small>День ${i + 1}</small><b>${label(g)}</b></li>`).join('')}</ol>
     <button class="big gold" data-claim ${gift ? '' : 'disabled'}>${gift ? 'Забрать' : 'Приходи завтра'}</button>`,
    (d) => {
      d.querySelector('[data-claim]').onclick = () => {
        if (!meta.claimGift(wallet, day)) return;
        persist();
        play('coin');
        confetti();
        closeSheet();
        home();
      };
    }
  );
}

const votes = (n) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'голос' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'голоса' : 'голосов'}`;
const contents = ({ group, give, note }) =>
  [group !== 'coins' && give.coins && `${give.coins} ${coin()}`, give.joker && `🃏${give.joker}`, give.shuffle && `🔀${give.shuffle}`, give.freeze && `❄️${give.freeze}`, give.hint && `💡${give.hint}`, give.leaves && `🍃${give.leaves}`, give.energy && `⚡${give.energy}`, give.saves && `🔥×${give.saves}`].filter(Boolean).map(whole).concat(note ?? []).join(' · ');

function shopSheet() {
  const row = (item) => {
    const owned = wallet.owned.includes(item.id);
    const on = item.skin && wallet[item.skin[0]] === item.skin[1];
    const preview = item.skin ? `<i class="swatch of-${item.skin[0]} ${item.skin[1]}"></i>` : `<i class="swatch">${icon(item.id)}</i>`;
    return `<li>${preview}<span>${item.title}</span><button data-buy="${item.id}" ${on ? 'disabled' : ''}>${on ? 'Выбрано' : owned ? 'Выбрать' : `${item.price} ${coin()}`}</button></li>`;
  };
  const basics = [
    { id: 'table-emerald', title: 'Стол «Изумруд»', skin: ['table', 'emerald'] },
    { id: 'back-classic', title: 'Рубашка «Классика»', skin: ['back', 'classic'] }
  ];
  const offers = (group, title) =>
    `<h3>${title}</h3><ul class="list offers">${Object.entries(PACKS)
      .filter(([id, p]) => p.group === group && !(p.once && wallet.perks.bought.includes(id)) && !(p.ticket && events.hasTicket(wallet, week())))
      .map(([id, p]) => `<li><span><b>${p.title}</b><small>${contents(p)}</small></span><button data-pack="${id}">${votes(p.price)}</button></li>`)
      .join('')}</ul>`;
  sheet(
    'Лавка',
    `<p class="balance">${coin()} <b data-coins>${wallet.coins}</b></p>
     ${paid ? `${canWatch() ? `<button class="big" data-ad>+50 монет за рекламу (осталось ${care.adsLeft(wallet, today())})</button>` : ''}${offers('deal', 'Наборы')}${offers('streak', `Серия побед · защит: ${wallet.saves}`)}${offers('perk', 'Билет и реклама')}${offers('coins', 'Монеты')}<h3>За монеты</h3>` : ''}
     <ul class="list">${[...meta.SHOP, ...basics].map(row).join('')}</ul>`,
    (d) => {
      d.onclick = async (e) => {
        const id = e.target.closest('[data-buy]')?.dataset.buy;
        const pack = e.target.closest('[data-pack]')?.dataset.pack;
        if (id) {
          const res = meta.buy(wallet, id);
          if (res === 'poor') return toast('Не хватает монет');
          persist();
          play('coin');
          shopSheet();
        }
        if (pack && (await purchase(pack))) shopSheet();
        if (e.target.closest('[data-ad]') && (await watchAd())) {
          wallet.coins += 50;
          persist();
          play('coin');
          shopSheet();
        }
      };
    }
  );
}

async function ratingSheet() {
  const stats = `<ul class="list"><li><span>Побед</span><b>${wallet.wins} из ${wallet.games}</b></li><li><span>Лучшая серия</span><b>${wallet.best}</b></li></ul>`;
  const buttons = `<button class="big gold" data-invite>Позвать друга</button>
    ${social.inVk ? '<button class="big" data-gift>🎁 Подарить друзьям</button><button class="big" data-friends>Сравниться с друзьями</button>' : ''}`;
  const bind = (d) => {
    d.querySelector('[data-invite]').onclick = async () => {
      if (await social.invite()) return;
      const how = await social.share(social.link(online ? `r=${online.id}` : ''));
      toast({ shared: 'Отправлено', copied: 'Ссылка скопирована', failed: 'Не получилось' }[how]);
    };
    d.querySelector('[data-gift]')?.addEventListener('click', async () => {
      const friends = await social.pickFriends();
      if (!friends?.length) return;
      const res = await api.gift(friends);
      if (!res) return toast('Не получилось отправить');
      toast(res.sent ? `Подарки отправлены: ${res.sent}` : 'Эти друзья ещё не играют или уже получили подарок');
    });
    d.querySelector('[data-friends]')?.addEventListener('click', async () => {
      friendIds = (await social.pickFriends()) ?? friendIds;
    localStorage.setItem('friends', JSON.stringify(friendIds));
      ratingSheet();
    });
  };
  sheet('Друзья и рейтинг', `${stats}${buttons}`, bind);
  const mine = sheetNumber;
  const cup = online && (await api.top(friendIds));
  if (!$('#sheet').open || mine !== sheetNumber) return;
  const table = cup?.rows.length
    ? `<h3>Кубок недели</h3><ol class="list top">${cup.rows.map((r) => `<li class="${r.me ? 'mine' : ''}"><i>${r.place}</i><span>${esc(r.name)}</span><b>${r.points}</b></li>`).join('')}</ol>`
    : `<p class="muted">${online ? 'На этой неделе ещё никто не сыграл. Будь первым.' : 'Общий рейтинг заработает, когда подключим сервер.'}</p>`;
  sheet('Друзья и рейтинг', `${table}${stats}${buttons}`, bind);
}

// ---------- wiring ----------

$('#new').onclick = () => game && !game.over && leaveSolo(solo);
$('#undo').onclick = undo;
$('#hint').onclick = hint;
$('#freeze').onclick = freeze;
$('#joker').onclick = () => boost('joker');
$('#shuffle').onclick = () => boost('shuffle');
$('#auto').onclick = autoFinish;
$('#give-up').onclick = askGiveUp;
$('#claim').onclick = askGiveUp;
$('#quit').onclick = askGiveUp;
$('#coach button').onclick = endCoach;

async function sync() {
  const profile = await api.hello(me.name, social.incoming().ref);
  if (!profile) return;
  online = profile;
  if (meta.restore(wallet, online.save)) toast('Кошелёк восстановлен');
  if (meta.receive(wallet, online.grants)) play('coin');
  wallet.perks = online.perks ?? wallet.perks;
  persist();
  // Confirm the goods only once the server holds a wallet that has them.
  if (online.grants.length && (await api.save(wallet))) api.ack(online.grants.map((g) => g.id));
  if (online.inbox.length && !game) {
    sheet('Пока тебя не было', `<ul class="list news">${online.inbox.map((text) => `<li><span>${esc(text)}</span></li>`).join('')}</ul>`);
  }
}

for (const [id, name] of [['new', 'plus'], ['undo', 'undo'], ['hint', 'hint'], ['freeze', 'freeze'], ['joker', 'joker'], ['shuffle', 'shuffle'], ['give-up', 'flag']]) {
  $(`#${id}`).insertAdjacentHTML('afterbegin', icon(name));
}
$('#quit').innerHTML = icon('back');

// Lets a browser test drive a game; removed from production builds.
if (import.meta.env.DEV) window.__dev = { game: () => game, act };

persist();
if (!resume()) home();
document.addEventListener('visibilitychange', () => document.hidden && online && api.save(wallet));
social.init().then(async (user) => {
  Object.assign(me, user);
  await sync();
  const back = care.visit(wallet, today());
  persist();
  if (game) return;
  home();
  if (!back) return;
  if ($('#sheet').open) return toast('С возвращением! Подарок уже в кошельке.');
  sheet('С возвращением!', `<p>Рады тебя видеть. Это тебе: ${reward(back)}</p><button class="big gold" data-ok>Спасибо</button>`, (d) => {
    d.querySelector('[data-ok]').onclick = closeSheet;
  });
});
