// Asynchronous duel: you play the same deal against a recording of somebody else's game.
// A recording is just the scoring timeline, small enough to travel inside a link.
import { GAMES } from './games/index.js';
import { mulberry32 } from './rng.js';

export const ROUND_MS = GAMES.k.roundMs;
export const FREEZE_MS = 20 * 1000;
export const MAX_FREEZES = 3;
export const MAX_BOOSTS = 3; // jokers and shuffles, each, per game

/** When a bot freezes the player: once a round, at a moment fixed by the deal. */
export const botFreezeAt = (seed, round) => Math.round((0.2 + mulberry32(seed ^ 0xf0f0)() * 0.5) * round);

const UP = 'ABCD';
const DOWN = 'EFGH';

/** events: [{ at: ms, suit: 0..3, d: 1|-1 }] in time order. */
export function encode({ mode = 'k', seed, name, events }) {
  let prev = 0;
  const body = events
    .map(({ at, suit, d }) => {
      const ds = Math.round(at / 100);
      const chunk = (ds - prev).toString(36) + (d > 0 ? UP : DOWN)[suit];
      prev = ds;
      return chunk;
    })
    .join('');
  return `2.${mode}.${seed.toString(36)}.${encodeURIComponent(name).replace(/\./g, '%2E')}.${body}`;
}

/** @returns {{mode:string,seed:number,name:string,events:Array}|null} null for anything malformed. */
export function decode(text) {
  const parts = String(text).split('.');
  if (parts.length !== 5 || parts[0] !== '2') return null;
  const [, mode, seed36, name, body] = parts;
  if (!Object.hasOwn(GAMES, mode)) return null;
  if (!/^[0-9a-z]{1,7}$/.test(seed36) || !/^([0-9a-z]{1,4}[A-H])*$/.test(body) || body.length > 2000) {
    return null;
  }
  let ds = 0;
  const events = [...body.matchAll(/([0-9a-z]+)([A-H])/g)].map(([, delta, letter]) => {
    ds += parseInt(delta, 36);
    const up = UP.indexOf(letter);
    return { at: ds * 100, suit: up >= 0 ? up : DOWN.indexOf(letter), d: up >= 0 ? 1 : -1 };
  });
  let safeName;
  try {
    safeName = decodeURIComponent(name).slice(0, 20);
  } catch {
    return null;
  }
  return { mode, seed: parseInt(seed36, 36) >>> 0, name: safeName, events };
}

/** Opponent's score at a moment of their own clock. */
export function replayAt(events, at) {
  const f = [0, 0, 0, 0];
  for (const e of events) {
    if (e.at > at) break;
    f[e.suit] = Math.max(0, Math.min(13, f[e.suit] + e.d));
  }
  return { f, score: f[0] + f[1] + f[2] + f[3] };
}

/** The rival's own clock: it stands still during each freeze. `freezes` = start times in ms. */
export function rivalClock(now, freezes) {
  let lost = 0;
  for (const at of freezes) lost += Math.max(0, Math.min(FREEZE_MS, now - at));
  return now - lost;
}

/** @returns {'win'|'lose'|'draw'|null} null while the duel is still running. */
export function outcome({ mine, theirs, elapsed, gaveUp = false, max = 52, round = ROUND_MS }) {
  if (mine === max) return 'win';
  if (theirs === max) return 'lose';
  if (gaveUp) return 'lose';
  if (elapsed < round) return null;
  if (mine === theirs) return 'draw';
  return mine > theirs ? 'win' : 'lose';
}

/** Bot speed for the three tournament rounds, ms per move. */
export const BOT_PACES = [4400, 3600, 2900];

/** Computer opponent. Always shown to the player as a bot. */
export function botRecording(mode, seed, paceMs = 3600, name = 'Бот') {
  const game = GAMES[mode];
  const rnd = mulberry32(seed ^ 0x5eed);
  const events = [];
  let at = 0;
  if (!game.solve) {
    // No solver for this game: a steady, slightly uneven pace instead of a replayed solution.
    for (let i = 0; i < game.max; i++) {
      at += Math.round((paceMs * 14 * (game.botSlowness ?? 1) * (0.7 + rnd() * 0.6)) / 100) * 100;
      events.push({ at, suit: i % 4, d: 1 });
    }
  } else {
    let s = game.deal(seed);
    for (const m of game.solve(s) || []) {
      at += Math.round((paceMs * (0.5 + rnd())) / 100) * 100;
      const next = game.apply(s, m);
      for (const e of game.events(s, next)) events.push({ at, ...e });
      s = next;
    }
  }
  return { mode, seed, name, events, bot: true };
}
