/**
 * Дурак вдвоём: очередь, приглашения и судья. Колоду тасует и обе руки держит сервер,
 * игроку уходят только его карты и счётчик карт соперника.
 *
 * Всё живёт в памяти: инстанс один, партия длится минуты. После перезапуска меняется `boot`,
 * и клиент по нему понимает, что партию потерял сервер, и возвращает билет.
 * Таймеров нет: сроки проверяются, когда приходит чей-нибудь запрос.
 */
import crypto from 'node:crypto';
import { apply, deal, legal, rankOf, suitOf, turn } from '../game/durak.js';

export const TURN_MS = 30000;
/** Столько без единого запроса — игрок ушёл. */
export const AWAY_MS = 45000;
/** Ищущий опрашивает сервер раз в полторы секунды; замолчал — из очереди выпал. */
export const QUEUE_MS = 6000;
export const ROOM_MS = 10 * 60 * 1000;
/** Сколько ждём, пока соперник увидит найденную партию. */
export const READY_MS = 10000;
export const FRIEND_READY_MS = 30000;
const KEEP_MS = 10 * 60 * 1000;
export const MAX_STRIKES = 2;
export const PHRASE_PAUSE_MS = 2000;
/** Фразы лежат на клиенте, сюда приходит только номер. */
export const PHRASE_COUNT = 10;
/** Столько своих ходов должен сделать выбывший, чтобы победа над ним стоила приза. */
export const MIN_MOVES = 8;

const live = (match) => match.status === 'pending' || match.status === 'playing';

export function createDurakService({ rnd = () => crypto.randomInt(2 ** 30) / 2 ** 30, now = Date.now } = {}) {
  const boot = crypto.randomBytes(6).toString('hex');
  /** Где сейчас игрок: в очереди, в своей комнате или за столом. Всегда что-то одно. */
  const players = new Map();
  const rooms = new Map();
  const matches = new Map();
  let sweptAt = -Infinity;

  const matchOf = (key) => {
    const entry = players.get(key);
    return entry?.type === 'match' ? matches.get(entry.id) : null;
  };

  function leaveSpot(key) {
    const entry = players.get(key);
    if (!entry) return;
    if (entry.type === 'room') rooms.delete(entry.code);
    players.delete(key);
  }

  function finish(match, winner, reason, at) {
    match.status = 'finished';
    match.winner = winner;
    match.reason = reason;
    match.endedAt = at;
    match.version += 1;
  }

  function cancel(match, reason, at) {
    match.status = 'cancelled';
    match.reason = reason;
    match.endedAt = at;
    match.version += 1;
    // Друг не дождался хозяина — ссылка продолжает работать.
    const [host] = match.keys;
    if (match.code && !match.seen[0] && players.get(host)?.id === match.id) {
      players.set(host, { type: 'room', code: match.code, seen: match.lastSeen[0], profile: match.profiles[0] });
      rooms.set(match.code, host);
    }
  }

  function autoMove(match, at) {
    const seat = turn(match.game);
    match.strikes[seat] += 1;
    if (match.strikes[seat] >= MAX_STRIKES) return finish(match, 1 - seat, 'timeout', at);
    const { trump, table } = match.game;
    const moves = legal(match.game);
    const cost = (c) => rankOf(c) + (suitOf(c) === trump ? 9 : 0);
    const move = seat !== match.game.attacker ? { type: 'take' }
      : table.length ? { type: 'pass' }
        : moves.sort((a, b) => cost(a.card) - cost(b.card))[0];
    return play(match, move, at);
  }

  function play(match, move, at) {
    const next = apply(match.game, move);
    if (!next) return false;
    match.game = next;
    match.version += 1;
    match.deadline = at + TURN_MS;
    if (next.winner !== null) finish(match, next.winner, 'cards', at);
    return true;
  }

  function tick(match, at) {
    if (match.status === 'pending') {
      if (at - match.createdAt > (match.code ? FRIEND_READY_MS : READY_MS)) cancel(match, 'no_show', at);
      return;
    }
    if (match.status !== 'playing') return;
    const gone = [0, 1].filter((seat) => at - match.lastSeen[seat] > AWAY_MS);
    if (gone.length === 2) cancel(match, 'abandoned', at);
    else if (gone.length === 1) finish(match, 1 - gone[0], 'left', at);
    else if (at >= match.deadline) autoMove(match, at);
  }

  function sweep(at) {
    if (at - sweptAt < 1000) return;
    sweptAt = at;
    for (const match of matches.values()) {
      tick(match, at);
      if (!live(match) && at - match.endedAt > KEEP_MS) {
        matches.delete(match.id);
        match.keys.forEach((key) => { if (players.get(key)?.id === match.id) players.delete(key); });
      }
    }
    for (const [key, entry] of players) {
      if (entry.type === 'queue' && at - entry.seen > QUEUE_MS * 10) leaveSpot(key);
      if (entry.type === 'room' && at - entry.seen > ROOM_MS) leaveSpot(key);
    }
  }

  /** Соперник бросил партию, толком не играя: иначе приз набивают вторым аккаунтом. */
  function hollow(match) {
    return ['gave_up', 'left', 'timeout'].includes(match.reason) && match.moves[1 - match.winner] < MIN_MOVES;
  }

  function view(match, seat, at) {
    const { game } = match;
    const other = 1 - seat;
    const dealt = match.status === 'playing' || match.status === 'finished';
    const myTurn = match.status === 'playing' && turn(game) === seat;
    const said = (who) => {
      const phrase = match.phrases[who];
      return phrase && at - phrase.at < 6000 ? { n: phrase.n, seq: phrase.seq } : null;
    };
    const base = {
      ok: true, boot, status: match.status, id: match.id, version: match.version, reason: match.reason,
      friend: Boolean(match.code),
      opp: { ...match.profiles[other], count: dealt ? game.hands[other].length : 6, away: at - match.lastSeen[other] > 8000 }
    };
    // Пока второй не подтвердил, карт не видно: иначе плохую раздачу можно бросить бесплатно.
    if (!dealt) return base;
    return {
      ...base,
      you: game.hands[seat],
      table: game.table,
      trump: game.trump,
      trumpCard: game.deck.length ? game.trumpCard : null,
      deckCount: game.deck.length,
      attacking: game.attacker === seat,
      taking: game.taking,
      myTurn,
      moves: myTurn ? legal(game) : [],
      left: match.status === 'playing' ? Math.max(0, match.deadline - at) : 0,
      turnMs: TURN_MS,
      said: { me: said(seat), opp: said(other) },
      outcome: match.status !== 'finished' ? null : match.winner === 'draw' ? 'draw' : match.winner === seat ? 'win' : 'lose'
    };
  }

  /** Отметиться за столом и отдать игроку его половину. */
  function seatView(key, at) {
    const match = matchOf(key);
    const seat = match.keys.indexOf(key);
    match.lastSeen[seat] = at;
    if (match.status === 'pending') {
      match.seen[seat] = true;
      if (match.seen[0] && match.seen[1]) {
        match.status = 'playing';
        match.lastSeen = [at, at];
        match.deadline = at + TURN_MS;
        match.version += 1;
      }
    }
    const result = view(match, seat, at);
    // Отменённую партию показываем один раз и забываем.
    if (match.status === 'cancelled') players.delete(key);
    return result;
  }

  function start(keys, profiles, code, lastSeen, at) {
    const match = {
      id: crypto.randomBytes(8).toString('hex'),
      keys, profiles, code, lastSeen,
      status: 'pending', reason: '', winner: null, version: 0,
      game: deal(rnd), createdAt: at, endedAt: 0, deadline: 0,
      seen: [false, false], strikes: [0, 0], moves: [0, 0], claimed: [false, false], phrases: [null, null], said: 0
    };
    matches.set(match.id, match);
    keys.forEach((key) => players.set(key, { type: 'match', id: match.id }));
    return match;
  }

  /** Обновить состояние и вернуть игрока в его партию, если она ещё идёт. */
  function enter(key) {
    const at = now();
    sweep(at);
    const match = matchOf(key);
    if (match) tick(match, at);
    return { at, match: matchOf(key) };
  }

  function search(key, profile, at) {
    leaveSpot(key);
    for (const [other, entry] of players) {
      if (entry.type !== 'queue' || at - entry.seen > QUEUE_MS) continue;
      start([other, key], [entry.profile, profile], '', [entry.seen, at], at);
      return seatView(key, at);
    }
    players.set(key, { type: 'queue', seen: at, profile });
    return { ok: true, boot, status: 'searching' };
  }

  return {
    boot,

    state(key) {
      const { at, match } = enter(key);
      if (match) return seatView(key, at);
      const entry = players.get(key);
      if (entry?.type === 'queue') return search(key, entry.profile, at);
      if (entry?.type === 'room') {
        entry.seen = at;
        return { ok: true, boot, status: 'waiting', code: entry.code };
      }
      return { ok: true, boot, status: 'idle' };
    },

    /** Быстрый поиск: сесть к тому, кто уже ждёт, или ждать самому. */
    quick(key, profile) {
      const { at, match } = enter(key);
      if (match && live(match)) return seatView(key, at);
      return search(key, profile, at);
    },

    host(key, profile) {
      const { at, match } = enter(key);
      if (match && live(match)) return seatView(key, at);
      const entry = players.get(key);
      const code = entry?.type === 'room' ? entry.code : crypto.randomBytes(5).toString('hex');
      leaveSpot(key);
      players.set(key, { type: 'room', code, seen: at, profile });
      rooms.set(code, key);
      return { ok: true, boot, status: 'waiting', code };
    },

    join(key, { code } = {}, profile) {
      const { at, match } = enter(key);
      if (match && live(match)) return seatView(key, at);
      const hostKey = rooms.get(String(code || ''));
      if (!hostKey) return { ok: false, reason: 'no_room' };
      if (hostKey === key) return { ok: false, reason: 'own' };
      const host = players.get(hostKey);
      leaveSpot(key);
      rooms.delete(host.code);
      start([hostKey, key], [host.profile, profile], host.code, [host.seen, at], at);
      return seatView(key, at);
    },

    move(key, { id, version, move } = {}) {
      const { at, match } = enter(key);
      if (!match || match.id !== id) return this.state(key);
      const seat = match.keys.indexOf(key);
      match.lastSeen[seat] = at;
      // Старая версия — повторное нажатие или ход уже сделан за игрока по времени.
      if (match.status === 'playing' && version === match.version && turn(match.game) === seat && move
        && play(match, { type: move.type, card: move.card }, at)) {
        match.strikes[seat] = 0;
        match.moves[seat] += 1;
        return seatView(key, at);
      }
      return { ...seatView(key, at), refused: true };
    },

    say(key, { id, phrase } = {}) {
      const { at, match } = enter(key);
      if (!match || match.id !== id || match.status !== 'playing') return { ok: false, reason: 'no_match' };
      const seat = match.keys.indexOf(key);
      if (!Number.isInteger(phrase) || phrase < 0 || phrase >= PHRASE_COUNT) return { ok: false, reason: 'bad_phrase' };
      if (at - (match.phrases[seat]?.at ?? -Infinity) < PHRASE_PAUSE_MS) return { ok: false, reason: 'too_fast' };
      match.phrases[seat] = { n: phrase, at, seq: ++match.said };
      return seatView(key, at);
    },

    /** Отменить поиск, сдаться или закрыть законченную партию. Сдаться можно только назвав партию. */
    leave(key, { id } = {}) {
      const { at, match } = enter(key);
      if (!match) {
        leaveSpot(key);
        return { ok: true, boot, status: 'idle' };
      }
      const seat = match.keys.indexOf(key);
      if (match.status === 'pending') {
        players.delete(key);
        cancel(match, 'left', at);
      } else if (match.status === 'playing') {
        if (match.id !== id) return seatView(key, at);
        finish(match, 1 - seat, 'gave_up', at);
        return view(match, seat, at);
      } else {
        players.delete(key);
      }
      return { ok: true, boot, status: 'idle' };
    },

    /** Приз за партию выдаётся один раз. */
    claim(key, { id } = {}) {
      enter(key);
      const match = matches.get(String(id || ''));
      const seat = match ? match.keys.indexOf(key) : -1;
      if (seat < 0 || match.status !== 'finished') return { ok: false, reason: 'no_prize' };
      if (match.winner !== seat && match.winner !== 'draw') return { ok: false, reason: 'no_prize' };
      if (match.claimed[seat]) return { ok: false, reason: 'claimed' };
      match.claimed[seat] = true;
      return { ok: true, outcome: match.winner === 'draw' ? 'draw' : 'win', hollow: hollow(match) };
    }
  };
}

export default createDurakService;
