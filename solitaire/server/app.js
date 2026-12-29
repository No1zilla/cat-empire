// Game server: verified results, challenge recordings, weekly cup, referrals and VK payments.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { GAMES } from '../src/games/index.js';
import { PACKS, perksFrom } from '../src/packs.js';
import { judge, Rejected } from './referee.js';
import { MIN_FIGHTER } from '../src/battle.js';
import { verifyLaunch, verifyPayment } from './vk.js';
import { sendReminders } from './notify.js';

const REFERRAL = { coins: 100 };
const MAX_REFERRALS = 20;
const CLUB_SIZE = 50;
const CLUB_PRIZES = [{ coins: 500, leaves: 100, joker: 3 }, { coins: 300, leaves: 60 }, { coins: 150, leaves: 30 }];
const GIFT = { coins: 20, leaves: 5 };
const BODY_LIMIT = 64 * 1024;
const SAVE_LIMIT = 32 * 1024;
const TRACKED = ['game', 'ad', 'tutorial', 'buy_try', 'remind', 'favorite'];
const SUPPORT_PER_DAY = 3;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, name TEXT NOT NULL, rating INTEGER NOT NULL DEFAULT 1000, ref TEXT, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, player TEXT NOT NULL, mode TEXT NOT NULL, seed INTEGER NOT NULL, kind TEXT NOT NULL,
    level INTEGER, rival TEXT, started INTEGER NOT NULL, finished INTEGER, result TEXT, score INTEGER, events TEXT, week INTEGER, points INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS games_week ON games(week, player);
  CREATE INDEX IF NOT EXISTS games_mode ON games(mode, finished);
  CREATE TABLE IF NOT EXISTS grants(id INTEGER PRIMARY KEY, player TEXT NOT NULL, body TEXT NOT NULL, claimed INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS inbox(id INTEGER PRIMARY KEY, player TEXT NOT NULL, text TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS clubs(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS members(player TEXT PRIMARY KEY, club INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS club_prizes(player TEXT NOT NULL, week INTEGER NOT NULL, PRIMARY KEY(player, week));
  CREATE TABLE IF NOT EXISTS gifts(sender TEXT NOT NULL, receiver TEXT NOT NULL, day INTEGER NOT NULL, PRIMARY KEY(sender, receiver, day));
  CREATE TABLE IF NOT EXISTS orders(order_id TEXT PRIMARY KEY, player TEXT NOT NULL, item TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS events(player TEXT NOT NULL, day INTEGER NOT NULL, name TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 1, PRIMARY KEY(player, day, name));
  CREATE TABLE IF NOT EXISTS saves(player TEXT PRIMARY KEY, body TEXT NOT NULL, progress INTEGER NOT NULL, updated INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS support(id INTEGER PRIMARY KEY, player TEXT NOT NULL, text TEXT NOT NULL, created INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS reminders(player TEXT PRIMARY KEY, enabled INTEGER NOT NULL, seen INTEGER NOT NULL,
    sent INTEGER NOT NULL DEFAULT 0, unanswered INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0);
`;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const id = () => randomBytes(9).toString('base64url');
const weekOf = (ms) => Math.floor((Math.floor(ms / 86400000) + 3) / 7);
const clean = (name) => String(name ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 20) || 'Игрок';

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        reject(new HttpError(413, 'too large'));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function createApp({ database = ':memory:', secret = '', allowGuests = false, now = Date.now } = {}) {
  const db = new DatabaseSync(database);
  db.exec(SCHEMA);
  // A finished klondike game's blows: what a fight against this game replays.
  if (!db.prepare("SELECT 1 FROM pragma_table_info('games') WHERE name = 'blows'").get()) db.exec('ALTER TABLE games ADD COLUMN blows TEXT');
  const get = (sql, ...a) => db.prepare(sql).get(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const run = (sql, ...a) => db.prepare(sql).run(...a);

  function identify(req) {
    const user = verifyLaunch(req.headers['x-vk-params'] ?? '', secret, now());
    if (user) return `vk:${user}`;
    const guest = req.headers['x-guest'];
    if (allowGuests && /^[a-f0-9]{16,32}$/.test(guest ?? '')) return `g:${guest}`;
    throw new HttpError(401, 'unauthorized');
  }

  const player = (me) => {
    const row = get('SELECT * FROM players WHERE id = ?', me);
    if (!row) throw new HttpError(409, 'say hello first');
    return row;
  };

  const recordingOf = (gameId) => {
    const row = get(
      'SELECT g.*, p.name FROM games g JOIN players p ON p.id = g.player WHERE g.id = ? AND g.finished IS NOT NULL AND g.kind != ?',
      gameId,
      'solo'
    );
    return row && { id: row.id, mode: row.mode, seed: row.seed, name: row.name, events: JSON.parse(row.events) };
  };

  const fighterOf = (gameId) => {
    const row = get(
      'SELECT g.*, p.name FROM games g JOIN players p ON p.id = g.player WHERE g.id = ? AND g.blows IS NOT NULL',
      gameId
    );
    return row && { id: row.id, mode: row.mode, seed: row.seed, name: row.name, ...JSON.parse(row.blows) };
  };

  const perksOf = (me) => perksFrom(all('SELECT item, created FROM orders WHERE player = ? ORDER BY created', me));

  const clubTable = (week) =>
    all(
      `SELECT c.id, c.name, (SELECT count(*) FROM members WHERE club = c.id) size,
         coalesce((SELECT sum(g.points) FROM games g JOIN members m ON m.player = g.player WHERE m.club = c.id AND g.week = ?), 0) points
       FROM clubs c ORDER BY points DESC, c.id`,
      week
    ).filter((c) => c.size);

  /** Paid on the first visit of the following week to whoever actually played for a winning club. */
  function clubPrize(me) {
    const week = weekOf(now()) - 1;
    const mine = get('SELECT club FROM members WHERE player = ?', me);
    if (!mine || !get('SELECT 1 FROM games WHERE player = ? AND week = ? AND points > 0', me, week)) return;
    const place = clubTable(week).findIndex((c) => c.id === mine.club);
    if (place < 0 || place >= CLUB_PRIZES.length) return;
    if (!run('INSERT OR IGNORE INTO club_prizes(player, week) VALUES(?, ?)', me, week).changes) return;
    run('INSERT INTO grants(player, body) VALUES(?, ?)', me, JSON.stringify(CLUB_PRIZES[place]));
    run('INSERT INTO inbox(player, text) VALUES(?, ?)', me, `Твой клуб занял ${place + 1} место на прошлой неделе`);
  }

  function clubs(me) {
    const table = clubTable(weekOf(now()));
    const mine = get('SELECT club FROM members WHERE player = ?', me)?.club;
    const own = table.find((c) => c.id === mine);
    const members = own
      ? all(
          `SELECT p.name, m.player = ? me, coalesce(sum(g.points), 0) points FROM members m JOIN players p ON p.id = m.player
           LEFT JOIN games g ON g.player = m.player AND g.week = ? WHERE m.club = ? GROUP BY m.player ORDER BY points DESC`,
          me, weekOf(now()), mine
        ).map((r) => ({ ...r, me: Boolean(r.me) }))
      : [];
    return { mine: own ? { id: own.id, name: own.name, place: table.indexOf(own) + 1, members } : null, top: table.slice(0, 20) };
  }

  function joinClub(me, { id: club, name }) {
    player(me);
    let target = Number.isInteger(club) ? club : null;
    if (name !== undefined) {
      const title = String(name).replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24);
      if (title.length < 3) throw new HttpError(400, 'short name');
      run('INSERT OR IGNORE INTO clubs(name) VALUES(?)', title);
      target = get('SELECT id FROM clubs WHERE name = ?', title).id;
    }
    if (target === null) run('DELETE FROM members WHERE player = ?', me);
    else {
      if (!get('SELECT 1 FROM clubs WHERE id = ?', target)) throw new HttpError(404, 'no such club');
      if (get('SELECT count(*) n FROM members WHERE club = ?', target).n >= CLUB_SIZE) throw new HttpError(409, 'club is full');
      run('INSERT INTO members(player, club) VALUES(?, ?) ON CONFLICT(player) DO UPDATE SET club = excluded.club', me, target);
    }
    return clubs(me);
  }

  const count = (me, name) =>
    run('INSERT INTO events(player, day, name) VALUES(?, ?, ?) ON CONFLICT(player, day, name) DO UPDATE SET n = n + 1',
      me, Math.floor(now() / 86400000), name);

  function track(me, { name }) {
    player(me);
    if (!TRACKED.includes(name)) throw new HttpError(400, 'bad request');
    count(me, name);
    return { ok: true };
  }

  function remind(me, { on }) {
    player(me);
    run('INSERT INTO reminders(player, enabled, seen) VALUES(?, ?, ?) ON CONFLICT(player) DO UPDATE SET enabled = excluded.enabled, seen = excluded.seen',
      me, on === true ? 1 : 0, now());
    return { ok: true };
  }

  function support(me, { text }) {
    player(me);
    const message = String(text ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').trim().slice(0, 1000);
    if (message.length < 5) throw new HttpError(400, 'short message');
    const today = get('SELECT count(*) n FROM support WHERE player = ? AND created > ?', me, now() - 86400000).n;
    if (today >= SUPPORT_PER_DAY) throw new HttpError(429, 'too many messages');
    run('INSERT INTO support(player, text, created) VALUES(?, ?, ?)', me, message, now());
    return { ok: true };
  }

  function hello(me, body) {
    const name = clean(body.name);
    const known = get('SELECT id FROM players WHERE id = ?', me);
    if (known) run('UPDATE players SET name = ? WHERE id = ?', name, me);
    else {
      const ref = typeof body.ref === 'string' && body.ref !== me && get('SELECT id FROM players WHERE id = ?', body.ref) ? body.ref : null;
      run('INSERT INTO players(id, name, ref, created) VALUES(?, ?, ?, ?)', me, name, ref, now());
      // Guests cost nothing to mint, so only real VK accounts earn their inviter a reward.
      if (ref && me.startsWith('vk:') && get('SELECT count(*) n FROM players WHERE ref = ?', ref).n <= MAX_REFERRALS) {
        run('INSERT INTO grants(player, body) VALUES(?, ?)', ref, JSON.stringify(REFERRAL));
        run('INSERT INTO inbox(player, text) VALUES(?, ?)', ref, `${name} пришёл по твоему приглашению: +${REFERRAL.coins} монет`);
      }
    }
    clubPrize(me);
    count(me, 'open');
    run('UPDATE reminders SET seen = ?, unanswered = 0 WHERE player = ?', now(), me);
    const grants = all('SELECT id, body FROM grants WHERE player = ? AND claimed = 0', me).map((r) => ({ id: r.id, ...JSON.parse(r.body) }));
    const inbox = all('SELECT text FROM inbox WHERE player = ? AND seen = 0 ORDER BY id DESC LIMIT 10', me).map((r) => r.text);
    run('UPDATE inbox SET seen = 1 WHERE player = ?', me);
    const saved = get('SELECT body FROM saves WHERE player = ?', me);
    return { id: me, rating: player(me).rating, grants, inbox, perks: perksOf(me), save: saved ? JSON.parse(saved.body) : null };
  }

  /**
   * A copy of the wallet, so bought coins outlive a cleared phone. It is a backup, not an authority.
   * A wallet with less played and received never replaces one with more.
   */
  function save(me, { wallet }) {
    player(me);
    const body = JSON.stringify(wallet ?? null);
    if (!Number.isInteger(wallet?.games) || wallet.games < 0 || !Array.isArray(wallet.grants) || body.length > SAVE_LIMIT) {
      throw new HttpError(400, 'bad request');
    }
    run('INSERT INTO saves(player, body, progress, updated) VALUES(?, ?, ?, ?) ON CONFLICT(player) DO UPDATE SET body = excluded.body, progress = excluded.progress, updated = excluded.updated WHERE excluded.progress >= saves.progress',
      me, body, wallet.games + wallet.grants.length, now());
    return { ok: true };
  }

  /** One present a day to each friend who already plays; it costs the sender nothing. */
  function gift(me, { friends }) {
    const mine = player(me);
    if (!Array.isArray(friends) || friends.length > 50) throw new HttpError(400, 'bad request');
    // Guests are free to mint, so they cannot feed each other.
    if (!me.startsWith('vk:')) throw new HttpError(403, 'vk only');
    const day = Math.floor(now() / 86400000);
    let sent = 0;
    for (const friend of friends.filter((f) => /^\d{1,15}$/.test(f)).map((f) => `vk:${f}`)) {
      if (friend === me || !get('SELECT 1 FROM players WHERE id = ?', friend)) continue;
      if (!run('INSERT OR IGNORE INTO gifts(sender, receiver, day) VALUES(?, ?, ?)', me, friend, day).changes) continue;
      run('INSERT INTO grants(player, body) VALUES(?, ?)', friend, JSON.stringify(GIFT));
      run('INSERT INTO inbox(player, text) VALUES(?, ?)', friend, `${mine.name} прислал тебе подарок: +${GIFT.coins} монет`);
      sent += 1;
    }
    return { sent };
  }

  function ack(me, { ids }) {
    if (!Array.isArray(ids) || ids.length > 100 || !ids.every(Number.isInteger)) throw new HttpError(400, 'bad request');
    for (const grant of ids) run('UPDATE grants SET claimed = 1 WHERE id = ? AND player = ?', grant, me);
    return { ok: true };
  }

  const daily = new Map();
  function seedFor(mode, kind) {
    const G = GAMES[mode];
    if (kind !== 'daily') return G.seed(randomBytes(4).readUInt32LE());
    const day = Math.floor(now() / 86400000);
    const key = `${mode}:${day}`;
    if (!daily.has(key)) daily.set(key, G.seed(day * 1000));
    return daily.get(key);
  }

  function newGame(me, body) {
    player(me);
    const { mode, kind = 'duel', challengeId, level } = body;
    if (!Object.hasOwn(GAMES, mode) || !['duel', 'daily', 'solo', 'battle'].includes(kind)) throw new HttpError(400, 'bad request');
    let rival = null;
    if (kind === 'battle') {
      rival = fighterOf(String(challengeId));
      if (!rival || mode !== 'k') throw new HttpError(404, 'no such fighter');
    } else if (challengeId !== undefined) {
      rival = recordingOf(String(challengeId));
      if (!rival || rival.mode !== mode) throw new HttpError(404, 'no such challenge');
    }
    const seed = rival ? rival.seed : seedFor(mode, kind);
    const gameId = id();
    run(
      'INSERT INTO games(id, player, mode, seed, kind, level, rival, started) VALUES(?, ?, ?, ?, ?, ?, ?, ?)',
      gameId, me, mode, seed, kind, Number.isInteger(level) && level >= 0 && level <= 2 ? level : null, rival?.id ?? null, now()
    );
    return { gameId, seed };
  }

  function finish(me, gameId, body) {
    const mine = player(me);
    const game = get('SELECT * FROM games WHERE id = ? AND player = ?', gameId, me);
    if (!game) throw new HttpError(404, 'no such game');
    if (game.finished !== null) throw new HttpError(409, 'already finished');
    const rival = game.rival && get('SELECT player, events, blows FROM games WHERE id = ?', game.rival);
    const fight = game.kind === 'battle';
    let verdict;
    try {
      verdict = judge(game, body, now() - game.started, rival ? JSON.parse(fight ? rival.blows : rival.events) : null);
    } catch (e) {
      if (e instanceof Rejected) throw new HttpError(422, `rejected: ${e.message}`);
      throw e;
    }
    const { score, events, result, theirs, damage, blows, endAt } = verdict;

    const G = GAMES[game.mode];
    const week = weekOf(now());
    // One scoring attempt per deal: replaying a solved deal earns nothing.
    const repeat = get('SELECT 1 FROM games WHERE player = ? AND mode = ? AND seed = ? AND finished IS NOT NULL', me, game.mode, game.seed);
    const points = game.kind === 'solo' || repeat ? 0 : Math.round((score / G.max) * 52) + (result === 'win' ? 20 : 0);
    const worthFighting = game.mode === 'k' && blows?.reduce((sum, [, n]) => sum + n, 0) >= MIN_FIGHTER;
    run(
      'UPDATE games SET finished = ?, result = ?, score = ?, events = ?, week = ?, points = ?, blows = ? WHERE id = ?',
      now(), result, score, JSON.stringify(events), week, points,
      worthFighting ? JSON.stringify({ end: endAt, list: blows }) : null, gameId
    );

    let rating = mine.rating;
    if (game.kind !== 'solo' && !repeat) {
      const human = rival && rival.player !== me;
      const delta = result === 'win' ? (human ? 25 : 5) : result === 'lose' ? (human ? -15 : -3) : 0;
      rating = Math.max(0, rating + delta);
      run('UPDATE players SET rating = ? WHERE id = ?', rating, me);
      if (human) {
        const how = fight
          ? { win: 'победа за соперником', lose: 'твоя запись устояла', draw: 'ничья' }[result]
          : { win: 'и обыграл тебя', lose: 'и проиграл', draw: 'вничью' }[result];
        const text = fight
          ? `⚔️ Поединок с твоей партией, соперник ${mine.name}: ${how}, урон ${damage}:${theirs}`
          : `${mine.name} сыграл твою раздачу ${how}: ${score}:${theirs}`;
        run('INSERT INTO inbox(player, text) VALUES(?, ?)', rival.player, text);
      }
    }
    return { result, score, theirs, damage, rating };
  }

  function top(me, friends) {
    const week = weekOf(now());
    const ids = friends.split(',').filter((f) => /^\d{1,15}$/.test(f)).slice(0, 500).map((f) => `vk:${f}`);
    const filter = ids.length ? `AND g.player IN (${['?', ...ids.map(() => '?')].join()})` : '';
    const ranked = all(
      `SELECT g.player, p.name, sum(g.points) points FROM games g JOIN players p ON p.id = g.player
       WHERE g.week = ? ${filter} GROUP BY g.player HAVING points > 0 ORDER BY points DESC, g.player`,
      week, ...(ids.length ? [me, ...ids] : [])
    );
    const rows = ranked.map((r, i) => ({ place: i + 1, name: r.name, points: r.points, me: r.player === me }));
    const own = rows.find((r) => r.me);
    return { rows: rows.slice(0, 50).concat(own && own.place > 50 ? [own] : []) };
  }

  /** A random human recording to play against; this is what keeps duels alive with few players online. */
  function opponent(me, mode) {
    const row = get(
      `SELECT id FROM games WHERE mode = ? AND player != ? AND finished IS NOT NULL AND kind != 'solo' AND score > 0
       AND seed NOT IN (SELECT seed FROM games WHERE player = ? AND mode = ?) ORDER BY random() LIMIT 1`,
      mode, me, me, mode
    );
    return row ? recordingOf(row.id) : null;
  }

  /** Someone to fight: a friend's game first, else anybody's, on a deal this player has not seen. */
  function fighter(me, friends) {
    const ids = friends.split(',').filter((f) => /^\d{1,15}$/.test(f)).slice(0, 500).map((f) => `vk:${f}`);
    const pick = (only) =>
      get(
        `SELECT id, player FROM games WHERE mode = 'k' AND player != ? AND blows IS NOT NULL ${only}
         AND seed NOT IN (SELECT seed FROM games WHERE player = ? AND mode = 'k') ORDER BY random() LIMIT 1`,
        me, ...(only ? ids : []), me
      );
    const friend = ids.length ? pick(`AND player IN (${ids.map(() => '?').join()})`) : null;
    const row = friend ?? pick('');
    return row ? { ...fighterOf(row.id), friend: Boolean(friend) } : null;
  }

  function payment(raw) {
    const params = Object.fromEntries(new URLSearchParams(raw));
    const fail = (code, msg) => ({ error: { error_code: code, error_msg: msg, critical: true } });
    if (!verifyPayment(params, secret)) return fail(10, 'bad signature');
    const type = String(params.notification_type).replace(/_test$/, '');
    if (type === 'get_item') {
      const pack = Object.hasOwn(PACKS, params.item) && PACKS[params.item];
      // A one-off offer is not sold to the same player twice.
      if (pack?.once && perksOf(`vk:${params.user_id}`).bought.includes(params.item)) return fail(20, 'already bought');
      return pack ? { response: { item_id: params.item, title: pack.title, price: pack.price } } : fail(20, 'no such item');
    }
    if (type !== 'order_status_change' || params.status !== 'chargeable') return fail(100, 'unsupported');
    const pack = Object.hasOwn(PACKS, params.item) && PACKS[params.item];
    if (!pack) return fail(20, 'no such item');
    if (!/^\d+$/.test(params.order_id ?? '') || !/^\d+$/.test(params.receiver_id ?? '')) return fail(11, 'bad request');
    const buyer = `vk:${params.receiver_id}`;
    // VK repeats notifications; the primary key makes the grant happen exactly once.
    const added = run('INSERT OR IGNORE INTO orders(order_id, player, item, created) VALUES(?, ?, ?, ?)', params.order_id, buyer, params.item, now());
    if (added.changes && Object.keys(pack.give).length) run('INSERT INTO grants(player, body) VALUES(?, ?)', buyer, JSON.stringify(pack.give));
    return { response: { order_id: Number(params.order_id), app_order_id: Number(params.order_id) } };
  }

  async function route(req) {
    const url = new URL(req.url, 'http://local');
    const path = url.pathname;
    if (req.method === 'POST' && path === '/api/vk/payments') return payment(await readBody(req));
    if (path === '/api/health') return { ok: true };

    const me = identify(req);
    if (req.method === 'POST') {
      let body;
      try {
        body = JSON.parse((await readBody(req)) || '{}') ?? {};
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(400, 'bad json');
      }
      if (path === '/api/hello') return hello(me, body);
      if (path === '/api/games') return newGame(me, body);
      if (path === '/api/clubs') return joinClub(me, body);
      if (path === '/api/gifts') return gift(me, body);
      if (path === '/api/ack') return ack(me, body);
      if (path === '/api/save') return save(me, body);
      if (path === '/api/track') return track(me, body);
      if (path === '/api/remind') return remind(me, body);
      if (path === '/api/support') return support(me, body);
      const done = path.match(/^\/api\/games\/([\w-]{1,20})\/finish$/);
      if (done) return finish(me, done[1], body);
    } else if (req.method === 'GET') {
      const rec = path.match(/^\/api\/recordings\/([\w-]{1,20})$/);
      if (rec) {
        const found = recordingOf(rec[1]);
        if (found) return found;
      }
      if (path === '/api/opponent') return opponent(me, url.searchParams.get('mode') ?? 'k');
      if (path === '/api/fighter') return fighter(me, url.searchParams.get('friends') ?? '');
      const called = path.match(/^\/api\/fighters\/([\w-]{1,20})$/);
      if (called) {
        const found = fighterOf(called[1]);
        if (found) return found;
      }
      if (path === '/api/clubs') return clubs(me);
      if (path === '/api/top') return top(me, url.searchParams.get('friends') ?? '');
    }
    throw new HttpError(404, 'not found');
  }

  const server = createServer(async (req, res) => {
    // No cookies are used, so any origin may call; identity travels in signed headers.
    res.setHeader('access-control-allow-origin', '*');
    res.setHeader('access-control-allow-headers', 'content-type,x-vk-params,x-guest');
    if (req.method === 'OPTIONS') return res.writeHead(204).end();
    let status = 200;
    let body;
    try {
      body = await route(req);
    } catch (e) {
      status = e.status ?? 500;
      if (status === 500) console.error(e);
      body = { error: status === 500 ? 'server error' : e.message };
    }
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(body));
  });
  server.on('close', () => db.close());
  server.remind = (options) => sendReminders(db, { now: now(), ...options });
  return server;
}
