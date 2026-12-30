/** Джокер косынки: кладёт следующую карту самой отстающей масти в дом. */
const flip = (col) => (col.up.length || !col.down.length ? col : { down: col.down.slice(0, -1), up: [col.down.at(-1)] });

export function klondikeJoker(s) {
  let suit = -1;
  for (let i = 0; i < 4; i++) if (s.f[i].length < 13 && (suit < 0 || s.f[i].length < s.f[suit].length)) suit = i;
  if (suit < 0) return null;
  const card = suit * 13 + s.f[suit].length;
  const drop = (pile) => pile.filter((c) => c !== card);
  const f = s.f.slice();
  f[suit] = [...f[suit], card];
  return { ...s, stock: drop(s.stock), waste: drop(s.waste), f, t: s.t.map((col) => flip({ down: drop(col.down), up: drop(col.up) })) };
}
