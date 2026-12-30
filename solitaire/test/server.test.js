import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { createApp } from '../server/app.js';
import { verifyLaunch } from '../server/vk.js';
import { GAMES } from '../src/games/index.js';

const SECRET = 'test-secret';

function launch(user, ts) {
  const query = `vk_app_id=1&vk_ts=${ts}&vk_user_id=${user}`;
  return `${query}&sign=${createHmac('sha256', SECRET).update(query).digest('base64url')}`;
}

/** Closes itself when the test ends, passed or not: an open server would keep the whole run hanging. */
async function boot(t) {
  const clock = { t: Date.UTC(2026, 0, 14) };
  const server = createApp({ secret: SECRET, now: () => clock.t });
  await new Promise((r) => server.listen(0, r));
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (user, path, body) => {
    const res = await fetch(`${base}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-vk-params': launch(user, Math.floor(clock.t / 1000)) },
      body: body && JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() };
  };
  return { server, clock, base, call };
}

/** Plays `count` solver moves, one per second, and reports them the way the client does. */
function report(mode, seed, count = Infinity) {
  const moves = GAMES[mode].solve(GAMES[mode].deal(seed)).slice(0, count).map((m, i) => [(i + 1) * 1000, m]);
  return { moves, endAt: moves.length * 1000 };
}

test('launch signature: forged, altered and stale strings are refused', () => {
  const now = Date.UTC(2026, 0, 14);
  const good = launch(7, now / 1000);
  assert.equal(verifyLaunch(good, SECRET, now), '7');
  assert.equal(verifyLaunch(good.replace('vk_user_id=7', 'vk_user_id=8'), SECRET, now), null);
  assert.equal(verifyLaunch(good, 'other', now), null);
  assert.equal(verifyLaunch(good, SECRET, now + 3 * 86400000), null);
  assert.equal(verifyLaunch('vk_user_id=7', SECRET, now), null);
});

test('a duel is judged by replay, becomes a challenge, and the owner hears about it', async (t) => {
  const { clock, base, call } = await boot(t);
  assert.equal((await fetch(`${base}/top`)).status, 401);
  await call(1, 'hello', { name: 'Аня' });
  await call(2, 'hello', { name: 'Боря' });

  const a = (await call(1, 'games', { mode: 'p', kind: 'duel' })).body;
  clock.t += 120000;
  const done = await call(1, `games/${a.gameId}/finish`, report('p', a.seed));
  assert.equal(done.status, 200);
  assert.equal(done.body.result, 'win');
  assert.equal(done.body.score, 28);
  assert.equal((await call(1, `games/${a.gameId}/finish`, report('p', a.seed))).status, 409);

  const found = (await call(2, 'opponent?mode=p')).body;
  assert.equal(found.id, a.gameId);
  const b = (await call(2, 'games', { mode: 'p', kind: 'duel', challengeId: found.id })).body;
  assert.equal(b.seed, a.seed);
  clock.t += 30000;
  const lost = await call(2, `games/${b.gameId}/finish`, { ...report('p', b.seed, 3), gaveUp: true });
  assert.equal(lost.body.result, 'lose');
  assert.equal(lost.body.rating, 985);

  const inbox = (await call(1, 'hello', { name: 'Аня' })).body.inbox;
  assert.equal(inbox.length, 1);
  assert.match(inbox[0], /Боря/);

  const top = (await call(2, 'top')).body.rows;
  assert.deepEqual(top.map((r) => r.name), ['Аня', 'Боря']);
  assert.equal(top[1].me, true);
  assert.deepEqual((await call(2, 'top?friends=999')).body.rows.map((r) => r.name), ['Боря']);
});

test('made-up scores are rejected', async (t) => {
  const { clock, call } = await boot(t);
  await call(1, 'hello', { name: 'Ч' });
  const fresh = async () => (await call(1, 'games', { mode: 'k', kind: 'duel' })).body;
  const post = async (game, body) => (await call(1, `games/${game.gameId}/finish`, body)).status;

  let g = await fresh();
  clock.t += 600000;
  assert.equal(await post(g, { moves: [[10, { from: 't0', to: 'f', n: 13 }]], endAt: 20 }), 422, 'illegal move');
  assert.equal(await post(g, { moves: [[10, { from: 't9', to: 't8' }]], endAt: 20 }), 422, 'column that does not exist');
  assert.equal(await post(g, { moves: [[10, { from: '__proto__' }]], endAt: 20 }), 422, 'nonsense source');
  assert.equal(await post(g, { ...report('k', g.seed), endAt: 9e9 }), 422, 'clock from the future');
  const instant = GAMES.k.solve(GAMES.k.deal(g.seed)).map((m) => [5, m]);
  assert.equal(await post(g, { moves: instant, endAt: 5 }), 422, 'solved in five milliseconds');
  assert.equal(await post(g, { moves: Array(5).fill([1, { from: 'freeze' }]), endAt: 10 }), 422, 'too many freezes');
});

test('payments: signature checked, each order granted once', async (t) => {
  const { base, call } = await boot(t);
  const send = async (params, secret = SECRET) => {
    const data = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('');
    const sig = createHash('md5').update(data + secret).digest('hex');
    const res = await fetch(`${base}/vk/payments`, { method: 'POST', body: new URLSearchParams({ ...params, sig }) });
    return res.json();
  };
  const item = await send({ notification_type: 'get_item', item: 'coins300' });
  assert.equal(item.response.price, 4);
  assert.equal((await send({ notification_type: 'get_item', item: 'constructor' })).error.error_code, 20);
  const order = { notification_type: 'order_status_change', status: 'chargeable', item: 'coins300', order_id: '55', receiver_id: '1' };
  assert.equal((await send(order, 'forged')).error.error_code, 10);
  assert.equal((await send(order)).response.order_id, 55);
  assert.equal((await send(order)).response.order_id, 55);
  // Offered until the client confirms: a lost response must not lose a paid purchase.
  const [grant] = (await call(1, 'hello', { name: 'A' })).body.grants;
  assert.equal(grant.coins, 300);
  assert.equal((await call(1, 'hello', { name: 'A' })).body.grants.length, 1);
  await call(2, 'hello', { name: 'B' });
  await call(2, 'ack', { ids: [grant.id] });
  assert.equal((await call(1, 'hello', { name: 'A' })).body.grants.length, 1, 'another player cannot confirm it');
  await call(1, 'ack', { ids: [grant.id] });
  assert.deepEqual((await call(1, 'hello', { name: 'A' })).body.grants, []);
});

test('perks come from paid orders, and a one-off offer is not sold twice', async (t) => {
  const { base, call } = await boot(t);
  const send = async (params) => {
    const data = Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('');
    const sig = createHash('md5').update(data + SECRET).digest('hex');
    return (await fetch(`${base}/vk/payments`, { method: 'POST', body: new URLSearchParams({ ...params, sig }) })).json();
  };
  const buy = (item, order_id) => send({ notification_type: 'order_status_change', status: 'chargeable', item, order_id, receiver_id: '1' });
  await buy('noads', '1');
  await buy('starter', '2');
  const me = (await call(1, 'hello', { name: 'A' })).body;
  assert.equal(me.perks.noAds, true);
  assert.deepEqual(me.grants.map((g) => g.coins), [600], 'a perk without items makes no grant');
  assert.equal((await send({ notification_type: 'get_item', item: 'starter', user_id: '1' })).error.error_code, 20);
  assert.equal((await send({ notification_type: 'get_item', item: 'starter', user_id: '2' })).response.price, 5);
});

test('a present reaches a friend who plays, once a day', async (t) => {
  const { call } = await boot(t);
  await call(1, 'hello', { name: 'Аня' });
  await call(2, 'hello', { name: 'Боря' });
  assert.equal((await call(1, 'gifts', { friends: ['2', '999', '1'] })).body.sent, 1);
  assert.equal((await call(1, 'gifts', { friends: ['2'] })).body.sent, 0);
  const me = (await call(2, 'hello', { name: 'Боря' })).body;
  assert.deepEqual(me.grants.map((g) => g.coins), [20]);
});

test('clubs add up their members and pay the winners once', async (t) => {
  const { clock, call } = await boot(t);
  await call(1, 'hello', { name: 'Аня' });
  await call(2, 'hello', { name: 'Боря' });
  const made = (await call(1, 'clubs', { name: 'Тузы' })).body;
  assert.equal((await call(2, 'clubs', { id: made.mine.id })).body.mine.members.length, 2);
  const g = (await call(1, 'games', { mode: 'p', kind: 'duel' })).body;
  clock.t += 120000;
  await call(1, `games/${g.gameId}/finish`, report('p', g.seed));
  assert.ok((await call(2, 'clubs')).body.top[0].points > 0);
  clock.t += 7 * 86400000;
  assert.equal((await call(1, 'hello', { name: 'Аня' })).body.grants.length, 1);
  assert.equal((await call(1, 'hello', { name: 'Аня' })).body.grants.length, 1);
  assert.equal((await call(2, 'hello', { name: 'Боря' })).body.grants.length, 0, 'did not play');
});

test('a finished klondike game can be fought: replayed by the server, the owner hears about it', async (t) => {
  const { clock, call } = await boot(t);
  await call(1, 'hello', { name: 'Аня' });
  await call(2, 'hello', { name: 'Боря' });
  await call(3, 'hello', { name: 'Вика' });
  assert.equal((await call(2, 'fighter')).body, null);

  // Whole games: a short one may deal too little damage to be anybody's opponent.
  const a = (await call(1, 'games', { mode: 'k', kind: 'duel' })).body;
  clock.t += 600000;
  assert.equal((await call(1, `games/${a.gameId}/finish`, report('k', a.seed))).status, 200);
  const c = (await call(3, 'games', { mode: 'k', kind: 'duel' })).body;
  clock.t += 600000;
  await call(3, `games/${c.gameId}/finish`, report('k', c.seed));
  assert.equal((await call(1, 'fighter')).body.id, c.gameId, 'never your own game');

  const found = (await call(2, 'fighter?friends=1')).body;
  assert.equal(found.id, a.gameId, 'a friend comes first');
  assert.equal(found.friend, true);
  assert.ok(found.list.length && found.end > 0);
  assert.equal((await call(2, `fighters/${a.gameId}`)).body.seed, a.seed);
  assert.equal((await call(2, 'games', { mode: 'k', kind: 'battle', challengeId: 'nobody' })).status, 404);

  const b = (await call(2, 'games', { mode: 'k', kind: 'battle', challengeId: a.gameId })).body;
  assert.equal(b.seed, a.seed);
  clock.t += 600000;
  // Three moves, then nothing for minutes while the recording keeps going.
  const lost = (await call(2, `games/${b.gameId}/finish`, { ...report('k', b.seed, 3), endAt: 200000, gaveUp: true })).body;
  assert.equal(lost.result, 'lose');
  assert.equal(lost.rating, 985);
  assert.ok(lost.theirs > lost.damage);
  const inbox = (await call(1, 'hello', { name: 'Аня' })).body.inbox;
  assert.match(inbox[0], /Поединок.*Боря.*устояла/);
});

test('the wallet copy comes back, and an empty one never replaces it', async (t) => {
  const { call } = await boot(t);
  await call(1, 'hello', { name: 'A' });
  assert.equal((await call(1, 'hello', { name: 'A' })).body.save, null);
  assert.equal((await call(1, 'save', { wallet: { games: 3, grants: [1], coins: 900 } })).status, 200);
  assert.equal((await call(1, 'save', { wallet: { games: 0, grants: [], coins: 150 } })).status, 200);
  assert.equal((await call(1, 'hello', { name: 'A' })).body.save.coins, 900);
  await call(1, 'save', { wallet: { games: 3, grants: [1], coins: 40 } });
  assert.equal((await call(1, 'hello', { name: 'A' })).body.save.coins, 40, 'spending is kept');
  assert.equal((await call(1, 'save', { wallet: { coins: 5 } })).status, 400);
  await call(2, 'hello', { name: 'B' });
  assert.equal((await call(2, 'hello', { name: 'B' })).body.save, null, 'nobody sees another wallet');
});
