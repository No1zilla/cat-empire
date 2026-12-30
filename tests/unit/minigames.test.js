import assert from 'node:assert';
import { apply, beats, botMove, deal, legal, turn } from '../../src/game/minigames/durak.js';
import { VaultService, mergeVaults } from '../../src/game/Vault.js';
import { FREE_TICKETS_PER_DAY } from '../../src/config/minigames.js';
import { mulberry32 } from '../../src/game/minigames/patience/rng.js';
import { deal as deal3, score } from '../../src/game/minigames/patience/engine.js';
import { moves, winnableSeed } from '../../src/game/minigames/patience/solver.js';
import { klondikeJoker } from '../../src/game/minigames/patience/joker.js';

export default async function runMinigamesTests() {
  // Косынка берёт движок из solitaire/: если его там переделают, сломаться должно здесь, а не у игрока.
  const table = deal3(winnableSeed(12345, 1), 1);
  assert.strictEqual(table.t.length, 7);
  assert.strictEqual(table.stock.length + table.waste.length, 24);
  assert.ok(moves(table).length > 0);
  assert.strictEqual(score(klondikeJoker(table)), score(table) + 1, 'Джокер кладёт одну карту домой');

  // Козырь бьёт чужую масть, младшая своей не бьёт.
  assert.ok(beats(9 * 2, 8, 2), 'шестёрка козырей бьёт туза');
  assert.ok(!beats(0, 1, 2), 'младшая не бьёт старшую');
  assert.ok(!beats(9, 8, 2), 'чужая некозырная не бьёт');

  // Партии бот против бота: всегда кончаются, карты не теряются и не двоятся.
  const rnd = mulberry32(7);
  const results = new Set();
  for (let game = 0; game < 400; game++) {
    let s = deal(rnd);
    let gone = 0;
    for (let step = 0; s.winner === null; step++) {
      assert.ok(step < 2000, `партия ${game} не кончается`);
      // Половину ходов — случайные допустимые, чтобы пройти по редким веткам.
      const moves = legal(s);
      const move = game % 2 ? botMove(s) : moves[Math.floor(rnd() * moves.length)];
      const next = apply(s, move);
      assert.ok(next, `ход бота отклонён: ${JSON.stringify(move)} за ${turn(s)}`);
      if (move.type === 'pass' && !s.taking) gone += s.table.flatMap((p) => [p.a, p.d]).length;
      s = next;
      const inPlay = [...s.deck, ...s.hands[0], ...s.hands[1], ...s.table.flatMap((p) => (p.d === null ? [p.a] : [p.a, p.d]))];
      assert.strictEqual(new Set(inPlay).size, inPlay.length, 'карта раздвоилась');
      assert.strictEqual(inPlay.length + gone, 36, 'карта пропала');
    }
    results.add(s.winner);
  }
  assert.ok(results.has(0) && results.has(1), 'выигрывают обе стороны');

  // Билеты: сначала бесплатные, потом купленные; слияние не возвращает потраченное.
  const storage = { map: {}, getItem(k) { return this.map[k] ?? null; }, setItem(k, v) { this.map[k] = v; } };
  const vault = new VaultService({ storage, platform: {}, meta: {}, booster: {} });
  const now = Date.parse('2026-12-30T12:00:00Z');
  vault.addTickets(2);
  for (let i = 0; i < FREE_TICKETS_PER_DAY + 2; i++) assert.ok(vault.useTicket(now), `билет ${i}`);
  assert.ok(!vault.useTicket(now), 'билеты кончились');
  const stale = { games: { ...vault.data.games, spent: 0, free: 0 } };
  const merged = mergeVaults(vault.data, stale);
  assert.strictEqual(merged.games.spent, 2);
  assert.strictEqual(merged.games.free, FREE_TICKETS_PER_DAY);
  assert.strictEqual(vault.ticketsLeft(now + 86400000 * 2), FREE_TICKETS_PER_DAY, 'назавтра снова бесплатные');
  vault.setBack('wizard');
  assert.ok(mergeVaults(vault.data, {}).games.backs.includes('wizard'), 'купленная рубашка не теряется');
  clearTimeout(vault._timer);

  console.log('✅ Косынка и дурак: правила, бот, билеты');
}
