import assert from 'node:assert';
import crypto from 'node:crypto';
import express from '../../server/node_modules/express/index.js';
import * as client from '../../src/game/minigames/durak.js';
import * as server from '../../server/src/game/durak.js';
import { mulberry32 } from '../../src/game/minigames/patience/rng.js';
import { DURAK_PHRASES, INVITE_PARAM } from '../../src/config/durakOnline.js';
import { createDurakService, AWAY_MS, MIN_MOVES, PHRASE_COUNT, QUEUE_MS, READY_MS, TURN_MS } from '../../server/src/services/durakService.js';
import { cleanName } from '../../server/src/services/durakProfile.js';

// Другие тесты подменяют global.fetch: берём настоящий, пока его не тронули.
const realFetch = globalThis.fetch;
const ann = { name: 'Аня', level: 5 };
const bob = { name: 'Боб', level: 9 };

function table(seed = 1) {
  const clock = { t: 1_000_000 };
  const service = createDurakService({ rnd: mulberry32(seed), now: () => clock.t });
  return { service, clock, wait: (ms) => { clock.t += ms; } };
}

/** Двое в партии: A ждал, B пришёл вторым. */
function seated(seed) {
  const t = table(seed);
  assert.strictEqual(t.service.quick('a', ann).status, 'searching');
  assert.strictEqual(t.service.quick('b', bob).status, 'pending');
  const a = t.service.state('a');
  const b = t.service.state('b');
  assert.strictEqual(a.status, 'playing');
  assert.strictEqual(b.status, 'playing');
  return { ...t, id: a.id, a, b };
}

const mover = (t) => (t.service.state('a').myTurn ? 'a' : 'b');

function sameRules() {
  const rnd = mulberry32(99);
  for (let game = 0; game < 300; game++) {
    let one = client.deal(mulberry32(game));
    let two = server.deal(mulberry32(game));
    for (let step = 0; one.winner === null; step++) {
      assert.ok(step < 2000);
      assert.deepStrictEqual(two, one);
      const moves = client.legal(one);
      assert.deepStrictEqual(server.legal(two), moves);
      assert.strictEqual(server.turn(two), client.turn(one));
      const stray = { type: ['attack', 'defend', 'take', 'pass'][step % 4], card: step % 36 };
      assert.deepStrictEqual(server.apply(two, stray), client.apply(one, stray), 'копии по-разному судят чужой ход');
      const move = moves[Math.floor(rnd() * moves.length)];
      one = client.apply(one, move);
      two = server.apply(two, move);
    }
    assert.deepStrictEqual(two, one);
  }
}

function wholeMatch() {
  const results = new Set();
  for (let seed = 1; seed <= 25; seed++) {
    const t = seated(seed);
    const { service, id } = t;
    const rnd = mulberry32(seed * 7);
    assert.strictEqual(t.a.you.length, 6);
    assert.strictEqual(t.a.opp.count, 6);
    assert.strictEqual(t.a.opp.name, 'Боб');
    assert.ok(!t.a.you.some((c) => t.b.you.includes(c)));
    assert.deepStrictEqual(Object.keys(t.a).filter((k) => /hand|deck$|game/i.test(k)), [], 'в ответе нет чужих карт и колоды');
    for (let step = 0; ; step++) {
      assert.ok(step < 2000, 'партия не кончается');
      const key = mover(t);
      const view = service.state(key);
      if (view.status === 'finished') break;
      assert.strictEqual(view.myTurn, true);
      const other = key === 'a' ? 'b' : 'a';
      assert.strictEqual(service.state(other).moves.length, 0, 'не в свой ход ходов нет');
      assert.strictEqual(service.move(other, { id, version: view.version, move: view.moves[0] }).refused, true, 'чужой ход отклонён');
      assert.strictEqual(service.move(key, { id, version: view.version - 1, move: view.moves[0] }).refused, true, 'старая версия отклонена');
      assert.strictEqual(service.move(key, { id, version: view.version, move: { type: 'attack', card: 99 } }).refused, true);
      const move = view.moves[Math.floor(rnd() * view.moves.length)];
      const next = service.move(key, { id, version: view.version, move });
      assert.ok(!next.refused, `ход отклонён: ${JSON.stringify(move)}`);
      t.wait(500);
    }
    const a = service.state('a');
    const b = service.state('b');
    results.add(a.outcome);
    assert.strictEqual(a.reason, 'cards');
    assert.strictEqual(b.outcome, { win: 'lose', lose: 'win', draw: 'draw' }[a.outcome]);
    const prizes = [service.claim('a', { id }), service.claim('b', { id })];
    assert.strictEqual(prizes.filter((p) => p.ok).length, a.outcome === 'draw' ? 2 : 1);
    assert.ok(!service.claim('a', { id }).ok && !service.claim('b', { id }).ok, 'приз выдаётся один раз');
    assert.ok(!service.claim('чужой', { id }).ok);
    assert.strictEqual(service.leave('a', { id }).status, 'idle');
    assert.strictEqual(service.quick('a', ann).status, 'searching', 'после партии можно искать снова');
  }
  assert.ok(results.has('win') && results.has('lose'));
}

function clocksAndExits() {
  // Время вышло: ходит сервер. Второй раз подряд — поражение.
  let t = seated(3);
  const slow = mover(t);
  const fast = slow === 'a' ? 'b' : 'a';
  t.wait(TURN_MS);
  t.service.state(fast);
  let view = t.service.state(slow);
  assert.strictEqual(view.status, 'playing');
  assert.strictEqual(view.table.length, 1, 'за молчащего положена младшая карта');
  for (let i = 0; i < 6 && view.status === 'playing'; i++) {
    const now = mover(t);
    if (now === fast) {
      const mine = t.service.state(fast);
      t.service.move(fast, { id: t.id, version: mine.version, move: mine.moves.at(-1) });
    } else {
      t.wait(TURN_MS / 2);
      t.service.state(fast);
      t.service.state(slow);
      t.wait(TURN_MS / 2);
      t.service.state(fast);
    }
    view = t.service.state(slow);
  }
  assert.strictEqual(view.status, 'finished');
  assert.strictEqual(view.reason, 'timeout');
  assert.strictEqual(view.outcome, 'lose');

  // Соперник пропал.
  t = seated(4);
  for (let i = 0; i <= AWAY_MS / 5000; i++) {
    t.wait(5000);
    view = t.service.state('a');
  }
  assert.strictEqual(view.status, 'finished');
  assert.ok(['left', 'timeout'].includes(view.reason));
  assert.strictEqual(view.outcome, 'win');
  assert.ok(t.service.claim('a', { id: t.id }).ok);

  // Пропали оба — никто не выиграл.
  t = seated(5);
  t.wait(AWAY_MS + 1);
  view = t.service.state('a');
  assert.strictEqual(view.status, 'cancelled');
  assert.strictEqual(view.reason, 'abandoned');

  // Сдался: только назвав партию.
  t = seated(6);
  assert.strictEqual(t.service.leave('a', {}).status, 'playing');
  assert.strictEqual(t.service.leave('a', { id: t.id }).outcome, 'lose');
  assert.strictEqual(t.service.state('b').reason, 'gave_up');
  assert.strictEqual(t.service.state('b').outcome, 'win');

  // Ждавший не отозвался — партия не началась, карт никто не видел.
  t = table();
  t.service.quick('a', ann);
  const pending = t.service.quick('b', bob);
  assert.strictEqual(pending.you, undefined);
  t.wait(READY_MS + 1);
  view = t.service.state('b');
  assert.strictEqual(view.status, 'cancelled');
  assert.strictEqual(t.service.quick('b', bob).status, 'searching');

  // Переставший ждать в очереди не достаётся следующему.
  t = table();
  t.service.quick('a', ann);
  t.wait(QUEUE_MS + 1);
  assert.strictEqual(t.service.quick('b', bob).status, 'searching');
  assert.strictEqual(t.service.state('a').status, 'pending', 'вернулся — нашёл ждущего');

  // Отмена поиска.
  t = table();
  t.service.quick('a', ann);
  t.service.leave('a', {});
  assert.strictEqual(t.service.quick('b', bob).status, 'searching');
}

/** Ранняя сдача соперника приза не даёт, сдача после игры — даёт. */
function earlyExits() {
  let t = seated(6);
  t.service.leave('a', { id: t.id });
  assert.strictEqual(t.service.claim('b', { id: t.id }).hollow, true);

  t = seated(6);
  const made = { a: 0, b: 0 };
  while (made.a < MIN_MOVES) {
    const key = mover(t);
    const view = t.service.state(key);
    assert.strictEqual(view.status, 'playing');
    assert.ok(!t.service.move(key, { id: t.id, version: view.version, move: view.moves[0] }).refused);
    made[key] += 1;
  }
  t.service.leave('a', { id: t.id });
  assert.strictEqual(t.service.claim('b', { id: t.id }).hollow, false);
}

function friends() {
  const t = table();
  const { code, status } = t.service.host('a', ann);
  assert.strictEqual(status, 'waiting');
  assert.strictEqual(INVITE_PARAM.exec(`#durak=${code}`)?.[1], code);
  assert.strictEqual(t.service.host('a', ann).code, code, 'повторное приглашение — та же ссылка');
  assert.strictEqual(t.service.quick('x', bob).status, 'searching', 'комната друга не попадает в общий поиск');
  assert.strictEqual(t.service.join('a', { code }, ann).reason, 'own');
  assert.strictEqual(t.service.join('b', { code: 'нет' }, bob).reason, 'no_room');
  assert.strictEqual(t.service.join('b', { code }, bob).status, 'pending');
  assert.strictEqual(t.service.join('c', { code }, bob).reason, 'no_room', 'третьему места нет');
  assert.strictEqual(t.service.state('a').status, 'playing');
  assert.strictEqual(t.service.state('b').friend, true);

  // Хозяин вышел из игры, пока слал ссылку: друг узнаёт об этом, а ссылка остаётся живой.
  const away = table();
  const room = away.service.host('a', ann);
  away.service.join('b', { code: room.code }, bob);
  for (let i = 0; i < 8; i++) {
    away.wait(5000);
    if (away.service.state('b').status === 'cancelled') break;
  }
  assert.strictEqual(away.service.state('a').code, room.code);
  assert.strictEqual(away.service.join('b', { code: room.code }, bob).status, 'pending');
}

function phrases() {
  const t = seated(8);
  assert.strictEqual(PHRASE_COUNT, DURAK_PHRASES.length);
  assert.ok(t.service.say('a', { id: t.id, phrase: 1 }).ok);
  assert.strictEqual(t.service.state('b').said.opp.n, 1);
  assert.strictEqual(t.service.say('a', { id: t.id, phrase: 2 }).reason, 'too_fast');
  assert.strictEqual(t.service.say('b', { id: t.id, phrase: 'привет' }).reason, 'bad_phrase');
  assert.strictEqual(t.service.say('b', { id: t.id, phrase: 99 }).reason, 'bad_phrase');
  assert.strictEqual(cleanName('Вася vk.com/x +7 900'), 'Вася vkcomx');
}

/** Ручки закрыты так же, как двор: без подписи VK не пускают. */
async function guarded() {
  const { default: router } = await import('../../server/src/routes/durak.js');
  const app = express();
  app.use(express.json());
  app.use('/api/durak', router);
  const http = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const secret = process.env.VK_APP_SECRET;
  process.env.VK_APP_SECRET = 'test-secret';
  try {
    const url = `http://127.0.0.1:${http.address().port}/api/durak`;
    const sign = (id) => {
      const query = `vk_app_id=1&vk_user_id=${id}`;
      return `${query}&sign=${crypto.createHmac('sha256', 'test-secret').update(query).digest('base64url')}`;
    };
    const call = (path, who, body) => realFetch(`${url}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(who ? { 'x-vk-sign': who } : {}) },
      body: body && JSON.stringify(body)
    });
    assert.strictEqual((await call('quick', 'vk_user_id=5', {})).status, 401);
    assert.strictEqual((await call('state', '')).status, 401);
    assert.strictEqual((await (await call('quick', sign(11), {})).json()).status, 'searching');
    assert.strictEqual((await (await call('quick', sign(12), {})).json()).status, 'pending');
    assert.strictEqual((await (await call('state', sign(11))).json()).status, 'playing');
  } finally {
    if (secret === undefined) delete process.env.VK_APP_SECRET;
    else process.env.VK_APP_SECRET = secret;
    http.close();
  }
}

export default async function runDurakOnlineTests() {
  sameRules();
  wholeMatch();
  clocksAndExits();
  earlyExits();
  friends();
  phrases();
  await guarded();
  console.log('✅ Дурак вдвоём: копии правил совпадают, сервер судит партию целиком.');
}
