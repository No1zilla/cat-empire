// Подкидной дурак вдвоём, колода 36. Карта 0..35: масть = c / 9 (0 ♥, 1 ♦, 2 ♣, 3 ♠), ранг = c % 9 (0 — шестёрка, 8 — туз).
// Игрок 0 — человек, игрок 1 — бот. Состояние не мутируется.
import { shuffle } from '../../../solitaire/src/rng.js';

export const suitOf = (c) => Math.floor(c / 9);
export const rankOf = (c) => c % 9;

export function beats(card, attack, trump) {
  if (suitOf(card) === suitOf(attack)) return rankOf(card) > rankOf(attack);
  return suitOf(card) === trump;
}

/** Ход за тем, кто должен отвечать прямо сейчас. */
export function turn(s) {
  const open = s.table.some((p) => p.d === null);
  return open && !s.taking ? 1 - s.attacker : s.attacker;
}

/** Козырь лежит в начале колоды и уходит последним; берут с конца. */
export function deal(rnd = Math.random) {
  const deck = shuffle(Array.from({ length: 36 }, (_, i) => i), rnd);
  const hands = [deck.splice(-6), deck.splice(-6)];
  const trump = suitOf(deck[0]);
  // Первым ходит тот, у кого младший козырь.
  const low = (h) => Math.min(99, ...h.filter((c) => suitOf(c) === trump).map(rankOf));
  const attacker = low(hands[1]) < low(hands[0]) ? 1 : 0;
  return { deck, trump, trumpCard: deck[0], hands, table: [], attacker, limit: 6, taking: false, winner: null };
}

/** @returns {Array} допустимые действия того, чей сейчас ход. */
export function legal(s) {
  if (s.winner !== null) return [];
  const who = turn(s);
  const hand = s.hands[who];
  if (who !== s.attacker) {
    const attack = s.table.find((p) => p.d === null).a;
    return [...hand.filter((c) => beats(c, attack, s.trump)).map((card) => ({ type: 'defend', card })), { type: 'take' }];
  }
  if (!s.table.length) return hand.map((card) => ({ type: 'attack', card }));
  const ranks = new Set(s.table.flatMap((p) => (p.d === null ? [p.a] : [p.a, p.d])).map(rankOf));
  const room = s.table.length < s.limit;
  return [...(room ? hand.filter((c) => ranks.has(rankOf(c))) : []).map((card) => ({ type: 'attack', card })), { type: 'pass' }];
}

export function apply(s, move) {
  if (!legal(s).some((m) => m.type === move.type && m.card === move.card)) return null;
  const who = turn(s);
  const hands = s.hands.map((h) => h.slice());
  const drop = (card) => hands[who].splice(hands[who].indexOf(card), 1);

  if (move.type === 'attack') {
    drop(move.card);
    // Сколько карт можно подкинуть, решается рукой защитника на начало захода.
    const limit = s.table.length ? s.limit : Math.min(6, s.hands[1 - s.attacker].length);
    return { ...s, hands, limit, table: [...s.table, { a: move.card, d: null }] };
  }
  if (move.type === 'defend') {
    drop(move.card);
    return { ...s, hands, table: s.table.map((p) => (p.d === null ? { a: p.a, d: move.card } : p)) };
  }
  if (move.type === 'take') return { ...s, taking: true };

  // pass: заход окончен.
  const defender = 1 - s.attacker;
  if (s.taking) hands[defender].push(...s.table.flatMap((p) => (p.d === null ? [p.a] : [p.a, p.d])));
  const deck = s.deck.slice();
  for (const p of [s.attacker, defender]) while (hands[p].length < 6 && deck.length) hands[p].push(deck.pop());
  let winner = null;
  if (!deck.length && (!hands[0].length || !hands[1].length)) {
    winner = hands[0].length ? 1 : hands[1].length ? 0 : 'draw';
  }
  return { ...s, deck, hands, table: [], taking: false, attacker: s.taking ? s.attacker : defender, winner };
}

/** Бережёт козыри, отбивается самой дешёвой картой, крупный козырь на пустяк не тратит. */
export function botMove(s) {
  const moves = legal(s);
  if (!moves.length) return null;
  const cost = (c) => rankOf(c) + (suitOf(c) === s.trump ? 9 : 0);
  const cards = moves.filter((m) => m.card !== undefined).sort((a, b) => cost(a.card) - cost(b.card));
  const best = cards[0];
  const rest = moves.find((m) => m.card === undefined);
  if (!best) return rest;
  if (turn(s) !== s.attacker) {
    return cost(best.card) >= 13 && s.deck.length > 10 && s.table.length < 2 ? rest : best;
  }
  if (!s.table.length) return best;
  return cost(best.card) < (s.deck.length ? 6 : 14) ? best : rest;
}
