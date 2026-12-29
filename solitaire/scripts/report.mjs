// Who comes back, what they buy and what they write. Usage: node scripts/report.mjs [database]
import { DatabaseSync } from 'node:sqlite';
import { PACKS } from '../src/packs.js';

const path = process.argv[2] ?? new URL('../server/local.sqlite', import.meta.url).pathname;
const db = new DatabaseSync(path, { readOnly: true });
const all = (sql, ...a) => db.prepare(sql).all(...a);

const opens = all("SELECT player, day FROM events WHERE name = 'open'");
const days = new Map();
for (const { player, day } of opens) days.set(player, (days.get(player) ?? new Set()).add(day));
const today = Math.floor(Date.now() / 86400000);

/** Share of players who came back on the Nth day after the first one. */
function retention(n) {
  const old = [...days.values()].filter((seen) => Math.min(...seen) + n < today);
  const back = old.filter((seen) => seen.has(Math.min(...seen) + n));
  return old.length ? `${Math.round((back.length / old.length) * 100)}% (${back.length} из ${old.length})` : 'ещё рано';
}

console.log(`Игроков: ${days.size}`);
console.log(`Вернулись на 1-й день: ${retention(1)}`);
console.log(`Вернулись на 7-й день: ${retention(7)}`);
console.log('\nПо дням (UTC), действие: игроков / раз');
for (const r of all('SELECT day, name, count(*) players, sum(n) times FROM events WHERE day > ? GROUP BY day, name ORDER BY day, name', today - 14)) {
  console.log(`${new Date(r.day * 86400000).toISOString().slice(0, 10)}  ${r.name}: ${r.players} / ${r.times}`);
}

const orders = all('SELECT item FROM orders');
const votes = orders.reduce((sum, o) => sum + (PACKS[o.item]?.price ?? 0), 0);
console.log(`\nПокупок: ${orders.length}, голосов: ${votes}`);

console.log('\nСообщения игроков:');
for (const m of all('SELECT created, player, text FROM support ORDER BY created DESC LIMIT 50')) {
  console.log(`${new Date(m.created).toISOString().slice(0, 16)}  ${m.player}: ${m.text}`);
}
