// Копия правил из src/game/minigames/durak.js: сервер деплоится один и до ../src не дотянется.
// Что обе копии ведут себя одинаково, проверяет tests/unit/durakOnline.test.js.
// Карта 0..35: масть = c / 9, ранг = c % 9. Состояние не мутируется.

export const suitOf = (c) => Math.floor(c / 9);
export const rankOf = (c) => c % 9;

function shuffle(list, rnd) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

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
