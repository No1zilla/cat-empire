// «Поединок»: klondike as a fight. Progress hits the rival; the rival winds up a trick that only
// fresh progress can stop. The table and its rules stay ordinary solitaire.

/** `first`/`every`: ms until a wind-up. `warn`: ms to answer it. `lasts`: how long a landed trick holds. */
export const RIVALS = [
  {
    id: 'zina',
    name: 'Буфетчица Зина',
    short: 'Зина',
    hp: 22,
    first: 45000,
    every: 42000,
    warn: 20000,
    lasts: 5000,
    trick: 'Заболтает: 5 секунд не до карт',
    say: {
      intro: 'Чайку? Садись, раскинем по одной.',
      swing: 'А вот послушай, что на пристани было…',
      hit: '…и тут она мне и говорит!',
      hurt: 'Ой, шустрые пальчики!',
      counter: 'Ладно-ладно, молчу.',
      win: 'Заходи ещё, пирожки стынут.',
      lose: 'Обыграли буфет! Аркадию только не говорите.'
    }
  },
  {
    id: 'arkady',
    name: 'Аркадий Палыч',
    short: 'Палыч',
    hp: 34,
    first: 40000,
    every: 34000,
    warn: 16000,
    lasts: 8000,
    trick: 'Задымит трубкой: стол в дыму 8 секунд',
    say: {
      intro: 'Я этот пасьянс раскладывал, когда вас ещё не было.',
      swing: 'Где тут мой табачок…',
      hit: 'Кхм. Дымок-то какой знатный.',
      hurt: 'Это вы где так выучились?',
      counter: 'Трубку выбили! Нахальство.',
      win: 'Опыт, молодёжь. Опыт.',
      lose: 'Сдаю партию. Капитану передайте: ставлю на вас.'
    }
  },
  {
    id: 'captain',
    name: 'Капитан Штормов',
    short: 'Капитан',
    hp: 46,
    first: 35000,
    every: 28000,
    warn: 14000,
    lasts: 8000,
    trick: 'Качнёт теплоход: стол плывёт 8 секунд',
    say: {
      intro: 'На моём судне выигрываю я. Обычно.',
      swing: 'Право руля! Держитесь!',
      hit: 'Штормит, а?',
      hurt: 'Пробоина!',
      counter: 'Отставить качку…',
      win: 'Курс прежний, победа моя.',
      lose: 'Честь по чести. Штурвал ваш.'
    }
  }
];

export const HEARTS = 3;
const HIDDEN = 21; // face-down cards in a fresh klondike deal

export const fresh = (rival) => ({ rival, hearts: HEARTS, hp: rival.hp, next: rival.first, swing: null, home: 0, open: 0 });

/** How far a klondike table has got. */
export const measure = (s) => ({
  home: s.f.reduce((sum, pile) => sum + pile.length, 0),
  open: HIDDEN - s.t.reduce((sum, column) => sum + column.down.length, 0)
});

/**
 * A card sent home is worth 2, a card turned face up 1. Only new ground counts (`mark` keeps the
 * high water), so undoing and redoing a move hits nobody twice.
 */
export function gain(mark, { home, open }) {
  const points = Math.max(0, home - mark.home) * 2 + Math.max(0, open - mark.open);
  mark.home = Math.max(mark.home, home);
  mark.open = Math.max(mark.open, open);
  return points;
}

/** Points hit the rival, double during a wind-up. @returns {{damage:number, counter:boolean}|null} */
export function strike(b, table) {
  const points = gain(b, table);
  if (!points) return null;
  const counter = b.swing !== null;
  const damage = counter ? points * 2 : points;
  b.hp = Math.max(0, b.hp - damage);
  if (counter) {
    b.swing = null;
    b.next = b.rival.every;
  }
  return { damage, counter };
}

/** Moves the rival's clock on. @returns {'swing'|'hit'|null} */
export function advance(b, dt) {
  if (b.swing !== null) {
    b.swing -= dt;
    if (b.swing > 0) return null;
    b.swing = null;
    b.next = b.rival.every;
    b.hearts -= 1;
    return 'hit';
  }
  b.next -= dt;
  if (b.next > 0) return null;
  b.swing = b.rival.warn;
  return 'swing';
}

export const verdict = (b, complete = false) => (b.hp <= 0 || complete ? 'win' : b.hearts <= 0 ? 'lose' : null);

// ---------- a fight with a person: the same deal against a recording of their game ----------

export const FIGHT_HP = 40; // both sides
export const MIN_FIGHTER = 12; // a game that did less than this is no opponent

/** Damage one side has dealt by the moment `at`. blows: [[ms, points]] in time order. */
export const dealt = (blows, at) => blows.reduce((sum, [t, points]) => (t <= at ? sum + points : sum), 0);

/** The moment these blows add up to FIGHT_HP, Infinity if they never do. */
export const knockout = (blows) => {
  let sum = 0;
  for (const [t, points] of blows) {
    sum += points;
    if (sum >= FIGHT_HP) return t;
  }
  return Infinity;
};

/**
 * First to FIGHT_HP wins; at the end of the round, whoever dealt more. `theirEnd` is when the
 * recorded game stopped: from then on a lead cannot be lost.
 * @returns {'win'|'lose'|'draw'|null} null while the fight is on.
 */
export function bout({ mine, theirs, elapsed, theirEnd, round, gaveUp = false }) {
  const [my, their] = [knockout(mine), knockout(theirs)];
  if (Math.min(my, their) <= elapsed) return my < their ? 'win' : my > their ? 'lose' : 'draw';
  if (gaveUp) return 'lose';
  const lead = dealt(mine, elapsed) - dealt(theirs, elapsed);
  if (elapsed >= round) return lead > 0 ? 'win' : lead < 0 ? 'lose' : 'draw';
  return elapsed >= theirEnd && lead > 0 ? 'win' : null;
}
