/**
 * Гонка косынки вдвоём: очередь и судья. Расклад у обоих один, каждый ход приходит сюда,
 * сервер повторяет его сам и ставит на него своё время. Очки клиент не присылает вовсе.
 * Карта, ушедшая домой, бьёт соперника на 2, открытая на столе — на 1. Побеждает тот,
 * кто первым набрал FIGHT_HP, а по истечении раунда — тот, кто набрал больше.
 *
 * Всё живёт в памяти, как у дурака: инстанс один, гонка длится минуты. После перезапуска
 * меняется `boot`, и клиент по нему возвращает билет. Таймеров нет: сроки проверяются,
 * когда приходит чей-нибудь запрос.
 */
import crypto from 'node:crypto';
import { apply, deal, score } from '../game/klondike.js';

export const FIGHT_HP = 40;
export const ROUND_MS = 5 * 60 * 1000;
export const COUNTDOWN_MS = 3000;
/** Столько без единого запроса за столом — игрок ушёл. Дольше перезагрузки, короче терпения. */
export const SILENT_MS = 25000;
/** Ищущий опрашивает сервер раз в секунду с небольшим; замолчал — ему пару не даём. */
export const QUEUE_MS = 6000;
/** Сколько ждём, пока соперник увидит найденную гонку. */
export const READY_MS = 10000;
const KEEP_MS = 10 * 60 * 1000;
/** Ушёл, не набрав и этого, — приза нет никому: иначе два аккаунта фармят его друг на друге. */
export const MIN_FIGHTER = 12;
export const BATCH = 100;
const MAX_MOVES = 3000;
export const PHRASE_PAUSE_MS = 2000;
/** Фразы лежат на клиенте, сюда приходит только номер. */
export const PHRASE_COUNT = 10;

/** Косынка сдаёт 21 карту рубашкой вверх. */
const HIDDEN = 21;
const FROM = /^(d|w|t[0-6]|f[0-3])$/;
const TO = /^(f|t[0-6])$/;

const live = (match) => match.status === 'pending' || match.status === 'playing';
const damage = (side) => side.blows.reduce((sum, [, points]) => sum + points, 0);

/** Когда удары этой стороны добрались до FIGHT_HP; Infinity — ещё не добрались. */
function knockout(side) {
  let sum = 0;
  for (const [at, points] of side.blows) {
    sum += points;
    if (sum >= FIGHT_HP) return at;
  }
  return Infinity;
}

/** Один ход на столе этой стороны. @returns {'illegal'|'speed'|null} почему ход не принят. */
function step(side, move, at) {
  const { from, to, n } = move ?? {};
  // Быстрее руки: не больше дюжины ходов в секунду.
  if (side.moves.length > at / 80 + 10) return 'speed';
  let next = null;
  if (from === 'undo') {
    next = side.history.at(-1);
  } else {
    if (typeof from !== 'string' || !FROM.test(from)) return 'illegal';
    if (from !== 'd' && !(typeof to === 'string' && TO.test(to))) return 'illegal';
    if (n !== undefined && !(Number.isInteger(n) && n >= 1 && n <= 13)) return 'illegal';
    next = apply(side.s, { from, to, n });
  }
  if (!next) return 'illegal';
  if (score(next) * 250 > at) return 'speed';
  if (from === 'undo') side.history.pop();
  else side.history.push(side.s);
  side.s = next;
  side.moves.push(from === 'undo' || from === 'd' ? { from } : { from, to, n });
  // Засчитывается только новое: отменить и сделать ход снова второй раз не ударит.
  const home = score(next);
  const open = HIDDEN - next.t.reduce((sum, column) => sum + column.down.length, 0);
  const points = Math.max(0, home - side.home) * 2 + Math.max(0, open - side.open);
  side.home = Math.max(side.home, home);
  side.open = Math.max(side.open, open);
  if (points) side.blows.push([at, points]);
  return null;
}

const plain = { take: () => crypto.randomBytes(4).readUInt32LE(), fill: () => {} };

export function createKlondikeService({ now = Date.now, dealer = plain } = {}) {
  const boot = crypto.randomBytes(6).toString('hex');
  /** Где сейчас игрок: в очереди или в гонке. */
  const players = new Map();
  const matches = new Map();
  let sweptAt = -Infinity;

  const matchOf = (key) => {
    const entry = players.get(key);
    return entry?.type === 'match' ? matches.get(entry.id) : null;
  };
  const seatOf = (match, key) => match.sides.findIndex((side) => side.key === key);

  function end(match, status, winner, reason, at) {
    match.status = status;
    match.winner = winner;
    match.reason = reason;
    match.endedAt = at;
  }
  const finish = (match, winner, reason, at) => end(match, 'finished', winner, reason, at);
  const cancel = (match, reason, at) => end(match, 'cancelled', null, reason, at);

  function judge(match, at) {
    const elapsed = at - match.startAt;
    if (match.status !== 'playing' || elapsed < 0) return;
    const [a, b] = match.sides;
    const [mine, theirs] = [knockout(a), knockout(b)];
    if (Math.min(mine, theirs) <= elapsed) {
      return finish(match, mine < theirs ? 0 : mine > theirs ? 1 : 'draw', 'knockout', at);
    }
    if (elapsed >= ROUND_MS) {
      const lead = damage(a) - damage(b);
      finish(match, lead > 0 ? 0 : lead < 0 ? 1 : 'draw', 'time', at);
    }
  }

  function tick(match, at) {
    if (match.status === 'pending') {
      if (at - match.createdAt > READY_MS) cancel(match, 'no_show', at);
      return;
    }
    judge(match, at);
    if (match.status !== 'playing') return;
    const gone = [0, 1].filter((seat) => at - Math.max(match.sides[seat].lastSeen, match.startAt) > SILENT_MS);
    if (gone.length === 2) cancel(match, 'abandoned', at);
    else if (gone.length === 1) finish(match, 1 - gone[0], 'left', at);
  }

  function sweep(at) {
    if (at - sweptAt < 1000) return;
    sweptAt = at;
    for (const match of matches.values()) {
      tick(match, at);
      if (!live(match) && at - match.endedAt > KEEP_MS) {
        matches.delete(match.id);
        match.sides.forEach(({ key }) => { if (players.get(key)?.id === match.id) players.delete(key); });
      }
    }
    for (const [key, entry] of players) {
      if (entry.type === 'queue' && at - entry.seen > QUEUE_MS * 10) players.delete(key);
    }
  }

  /** Ушедший почти ничего не сделал, или ничью сыграли, не играя. */
  function hollow(match) {
    const [a, b] = match.sides.map(damage);
    if (match.winner === 'draw') return a + b < MIN_FIGHTER;
    return ['gave_up', 'left'].includes(match.reason) && (match.winner === 0 ? b : a) < MIN_FIGHTER;
  }

  function view(match, seat, at, full) {
    const me = match.sides[seat];
    const other = match.sides[1 - seat];
    const dealt = match.status === 'playing' || match.status === 'finished';
    const base = {
      ok: true, boot, status: match.status, id: match.id, reason: match.reason,
      opp: { ...other.profile, away: at - other.lastSeen > 8000 }
    };
    // Пока второй не подтвердил, расклада не видно: иначе плохой можно бросить бесплатно.
    if (!dealt) return base;
    const said = (side) => (side.phrase && at - side.phrase.at < 6000 ? { n: side.phrase.n, seq: side.phrase.seq } : null);
    return {
      ...base,
      deal: deal(match.seed),
      startsIn: Math.max(0, match.startAt - at),
      left: match.status === 'playing' ? Math.min(ROUND_MS, Math.max(0, match.startAt + ROUND_MS - at)) : 0,
      hp: FIGHT_HP,
      damage: { me: damage(me), opp: damage(other) },
      accepted: me.moves.length,
      ...(full && { mine: me.moves }),
      said: { me: said(me), opp: said(other) },
      outcome: match.status !== 'finished' ? null : match.winner === 'draw' ? 'draw' : match.winner === seat ? 'win' : 'lose'
    };
  }

  /** Отметиться за столом и отдать игроку его половину. */
  function seatView(key, at, full = true) {
    const match = matchOf(key);
    const seat = seatOf(match, key);
    const side = match.sides[seat];
    side.lastSeen = at;
    if (match.status === 'pending') {
      side.ready = true;
      if (match.sides.every((s) => s.ready)) {
        match.status = 'playing';
        match.startAt = at + COUNTDOWN_MS;
        match.sides.forEach((s) => { s.lastSeen = at; });
      }
    }
    const result = view(match, seat, at, full);
    // Отменённую гонку показываем один раз и забываем.
    if (match.status === 'cancelled') players.delete(key);
    return result;
  }

  function start(entries, at) {
    const seed = dealer.take();
    const match = {
      id: crypto.randomBytes(8).toString('hex'),
      seed, status: 'pending', reason: '', winner: null,
      createdAt: at, startAt: 0, endedAt: 0, said: 0,
      sides: entries.map(([key, profile, seen]) => ({
        key, profile, lastSeen: seen, ready: false, claimed: false, phrase: null,
        s: deal(seed), history: [], moves: [], blows: [], home: 0, open: 0
      }))
    };
    matches.set(match.id, match);
    match.sides.forEach(({ key }) => players.set(key, { type: 'match', id: match.id }));
  }

  /** Обновить состояние и вернуть игрока в его гонку, если она ещё идёт. */
  function enter(key) {
    const at = now();
    sweep(at);
    const match = matchOf(key);
    if (match) tick(match, at);
    return { at, match: matchOf(key) };
  }

  function search(key, profile, at) {
    players.delete(key);
    for (const [other, entry] of players) {
      if (entry.type !== 'queue' || at - entry.seen > QUEUE_MS) continue;
      start([[other, entry.profile, entry.seen], [key, profile, at]], at);
      return seatView(key, at);
    }
    players.set(key, { type: 'queue', seen: at, profile });
    // Пока игрок ждёт, расклад успевают подобрать.
    dealer.fill();
    return { ok: true, boot, status: 'searching' };
  }

  return {
    boot,

    state(key) {
      const { at, match } = enter(key);
      if (match) return seatView(key, at);
      const entry = players.get(key);
      if (entry?.type === 'queue') return search(key, entry.profile, at);
      return { ok: true, boot, status: 'idle' };
    },

    /** Сесть к тому, кто уже ждёт, или ждать самому. */
    quick(key, profile) {
      const { at, match } = enter(key);
      if (match && live(match)) return seatView(key, at);
      return search(key, profile, at);
    },

    /** Новые ходы игрока (`from` — номер первого из них) и свежее состояние в ответ. */
    move(key, { id, from, moves } = {}) {
      const { at, match } = enter(key);
      if (!match || match.id !== id) return this.state(key);
      const side = match.sides[seatOf(match, key)];
      let refused = null;
      if (match.status === 'playing') {
        if (!Array.isArray(moves) || moves.length > BATCH || !Number.isInteger(from) || from < 0 || from > side.moves.length) {
          refused = 'illegal';
        } else {
          // Уже принятые ходы из повторной отправки пропускаем.
          for (const move of moves.slice(side.moves.length - from)) {
            if (match.status !== 'playing') break;
            if (at < match.startAt) refused = 'early';
            else if (side.moves.length >= MAX_MOVES) refused = 'illegal';
            else refused = step(side, move, at - match.startAt);
            if (refused) break;
            judge(match, at);
          }
        }
      }
      // Свои ходы целиком нужны клиенту, только чтобы переложить стол после отказа.
      const result = seatView(key, at, refused === 'illegal');
      return refused ? { ...result, refused } : result;
    },

    say(key, { id, phrase } = {}) {
      const { at, match } = enter(key);
      if (!match || match.id !== id || match.status !== 'playing') return { ok: false, reason: 'no_match' };
      if (!Number.isInteger(phrase) || phrase < 0 || phrase >= PHRASE_COUNT) return { ok: false, reason: 'bad_phrase' };
      const side = match.sides[seatOf(match, key)];
      if (at - (side.phrase?.at ?? -Infinity) < PHRASE_PAUSE_MS) return { ok: false, reason: 'too_fast' };
      side.phrase = { n: phrase, at, seq: ++match.said };
      return seatView(key, at, false);
    },

    /** Выйти из очереди, сдаться или закрыть законченную гонку. Сдаться можно только назвав гонку. */
    leave(key, { id } = {}) {
      const { at, match } = enter(key);
      if (match?.status === 'pending') cancel(match, 'left', at);
      else if (match?.status === 'playing') {
        if (match.id !== id) return seatView(key, at);
        const seat = seatOf(match, key);
        finish(match, 1 - seat, 'gave_up', at);
        return view(match, seat, at, false);
      }
      players.delete(key);
      return { ok: true, boot, status: 'idle' };
    },

    /** Приз за гонку выдаётся один раз. */
    claim(key, { id } = {}) {
      enter(key);
      const match = matches.get(String(id || ''));
      const seat = match ? seatOf(match, key) : -1;
      if (seat < 0 || match.status !== 'finished') return { ok: false, reason: 'no_prize' };
      if (match.winner !== seat && match.winner !== 'draw') return { ok: false, reason: 'no_prize' };
      if (match.sides[seat].claimed) return { ok: false, reason: 'claimed' };
      match.sides[seat].claimed = true;
      return { ok: true, outcome: match.winner === 'draw' ? 'draw' : 'win', hollow: hollow(match) };
    }
  };
}

export default createKlondikeService;
