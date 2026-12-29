// The server's own replay of a finished game. Nothing the client says about the score is trusted.
import { bout, dealt, gain, measure } from '../src/battle.js';
import { botRecording, BOT_PACES, MAX_BOOSTS, MAX_FREEZES, outcome, replayAt, rivalClock } from '../src/duel.js';
import { GAMES } from '../src/games/index.js';
import { mix } from '../src/games/boosters.js';

const FROM = /^(d|w|t[0-9]|f[0-3]|p([0-9]|1[0-9]|2[0-7])|undo|freeze|joker|shuffle)$/;
const TO = /^(f|t[0-9])$/;
const MAX_MOVES = 3000;
const SLACK_MS = 4000;

export class Rejected extends Error {}

const check = (ok, why) => {
  if (!ok) throw new Rejected(why);
};

/**
 * @param {{mode:string,seed:number,kind:string,level:number}} game as the server issued it
 * @param {{moves:Array,endAt:number,gaveUp?:boolean}} report from the client
 * @param {number} serverElapsed ms since the server issued the game
 * @param {Array|{end:number,list:Array}|null} rivalEvents recording of a human rival, or null;
 *   for a fight it is the rival's blows
 */
export function judge(game, report, serverElapsed, rivalEvents) {
  const G = GAMES[game.mode];
  const { moves, gaveUp = false } = report ?? {};
  let { endAt } = report ?? {};
  check(Array.isArray(moves) && moves.length <= MAX_MOVES, 'moves');
  check(Number.isInteger(endAt) && endAt >= 0 && endAt <= serverElapsed + SLACK_MS, 'clock');

  let state = G.deal(game.seed);
  const history = [];
  const events = [];
  const freezes = [];
  const used = { joker: 0, shuffle: 0 };
  const blows = [];
  const mark = { home: 0, open: 0 };
  const solo = game.kind === 'solo';
  const limit = solo ? Infinity : G.roundMs;
  let last = 0;

  for (const entry of moves) {
    check(Array.isArray(entry) && entry.length === 2, 'move');
    const [at, move] = entry;
    check(Number.isInteger(at) && at >= last && at <= endAt, 'order');
    last = at;
    if (at > limit) break;
    const { from, to, n } = move ?? {};
    check(typeof from === 'string' && FROM.test(from), 'from');
    check(to === undefined || (typeof to === 'string' && TO.test(to)), 'to');
    check(n === undefined || (Number.isInteger(n) && n >= 1 && n <= 104), 'n');

    if (from === 'freeze') {
      freezes.push(at);
      check(freezes.length <= MAX_FREEZES, 'freezes');
      continue;
    }
    let next;
    if (from === 'undo') {
      next = history.pop();
    } else {
      if (from === 'joker' || from === 'shuffle') check(++used[from] <= MAX_BOOSTS, from);
      try {
        next = from === 'joker' ? G.joker(state) : from === 'shuffle' ? mix(state, game.seed + used.shuffle) : G.apply(state, { from, to, n });
      } catch {
        next = null;
      }
      if (next) history.push(state);
    }
    check(next, 'illegal');
    for (const e of G.events(state, next)) events.push({ at, ...e });
    state = next;
    // Klondike games double as fighters for other players, so keep what each moment was worth.
    const points = G.family === 'k' ? gain(mark, measure(state)) : 0;
    if (points) blows.push([at, points]);
  }

  endAt = Math.min(endAt, limit);
  const score = G.score(state);
  // Nobody clears cards faster than this.
  check(endAt >= score * (G.max <= 8 ? 2000 : 250), 'speed');

  if (solo) return { score, events, endAt, theirs: null, result: score === G.max ? 'win' : 'lose' };

  if (game.kind === 'battle') {
    const fight = { mine: blows, theirs: rivalEvents.list, elapsed: endAt, theirEnd: rivalEvents.end, round: G.roundMs, gaveUp };
    // Stopping before the fight is decided is a surrender.
    const result = bout(fight) ?? 'lose';
    return { score, events, blows, endAt, damage: dealt(blows, endAt), theirs: dealt(rivalEvents.list, endAt), result };
  }

  const rival = rivalEvents ?? botRecording(game.mode, game.seed, BOT_PACES[game.level] ?? undefined).events;
  const theirs = replayAt(rival, rivalClock(endAt, freezes)).score;
  // Stopping early without a finished board is a surrender.
  const result = outcome({ mine: score, theirs, elapsed: endAt, gaveUp, max: G.max, round: G.roundMs }) ?? 'lose';
  return { score, events, blows, endAt, theirs, result };
}
