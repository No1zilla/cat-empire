// Run in the dev server page:  (await import('/test/browser-stress.js')).run()
// Plays random games through the real UI and checks that the table never drifts from the state.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);

/** Problems visible on the table right now (call after animations settle). */
export function audit() {
  const g = window.__dev.game();
  const board = $('#board');
  const out = [];
  const cards = [...board.querySelectorAll('.card')];
  if (cards.length !== g.G.cards) out.push(`cards ${cards.length}`);
  const layout = g.G.layout(g.s, board.clientWidth, board.clientHeight);
  const box = board.getBoundingClientRect();
  for (const c of layout.cards) {
    const el = board.querySelector(`.card[data-id="${c.id}"]`);
    if (!el || el.hidden) { out.push(`card ${c.id} hidden`); continue; }
    const r = el.getBoundingClientRect();
    if (Math.abs(r.left - box.left - c.x) > 1.5 || Math.abs(r.top - box.top - c.y) > 1.5) out.push(`card ${c.id} off by ${Math.round(r.left - box.left - c.x)},${Math.round(r.top - box.top - c.y)}`);
    if (el.classList.contains('up') !== c.up) out.push(`card ${c.id} wrong side`);
    if (Number(el.style.zIndex) !== c.z) out.push(`card ${c.id} z ${el.style.zIndex}!=${c.z}`);
    if (el.classList.contains('lifted')) out.push(`card ${c.id} still lifted`);
  }
  if (document.documentElement.scrollWidth > innerWidth) out.push('horizontal overflow');
  return out;
}

const point = (el) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + 6 };
};
const fire = (target, type, p, id = 1) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: p.x, clientY: p.y, pointerId: id }));

export async function run({ games = ['k', 'k3', 's', 's2', 's4', 'p'], steps = 120 } = {}) {
  const problems = [];
  const errors = [];
  const onError = (e) => errors.push(String(e.message ?? e.reason));
  addEventListener('error', onError);
  addEventListener('unhandledrejection', onError);
  for (const mode of games) {
    $('#sheet').open && $('#sheet').close();
    if (!$('#table').hidden) { $('#quit').click(); $('#sheet [data-yes]')?.click(); await wait(2500); }
    $('#result [data-act=home]:not([hidden])') && !$('#result').hidden && $('#result [data-act=home]').click();
    $(`[data-mode="${mode[0]}"], .tabs [data-mode^="${mode[0]}"]`).click();
    $(`[data-mode="${mode}"]`)?.click();
    $('[data-act=solo]').click();
    $('[data-act=solo]')?.click(); // double tap must not deal twice
    await wait(2500);
    for (let i = 0; i < steps; i++) {
      const g = window.__dev.game();
      if (!g || g.over) break;
      const playable = [...document.querySelectorAll('#board .card.playable')];
      const kind = Math.random();
      const el = playable[Math.floor(Math.random() * playable.length)];
      if (kind < 0.45 && el) { fire(el, 'pointerdown', point(el)); fire(window, 'pointerup', point(el)); }
      else if (kind < 0.7 && el) {
        const from = point(el);
        const to = { x: Math.random() * innerWidth, y: 100 + Math.random() * (innerHeight - 200) };
        fire(el, 'pointerdown', from);
        fire(window, 'pointermove', { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
        fire(window, 'pointerup', from, 2); // a second finger must not end the drag
        fire(window, 'pointermove', to);
        if (kind < 0.55) $('#undo').click(); // press a button while holding a card
        fire(window, kind < 0.6 ? 'pointercancel' : 'pointerup', to);
      }
      else if (kind < 0.82) { const m = g.G.hint(g.s); if (m) window.__dev.act(m); }
      else if (kind < 0.92) $('#undo').click();
      else if (kind < 0.95) { $('#hint').click(); $('#sheet').open && $('#sheet').close(); }
      else { const slot = $('#board .slot[data-from="d"]'); if (slot) { fire(slot, 'pointerdown', point(slot)); fire(window, 'pointerup', point(slot)); } }
      await wait(Math.random() < 0.2 ? 0 : 60);
      if (i % 30 === 29) {
        await wait(900);
        const found = audit();
        if (found.length) problems.push(`${mode} step ${i}: ${found.slice(0, 4).join('; ')}`);
      }
    }
    await wait(900);
    const g = window.__dev.game();
    if (g && !g.over) {
      const found = audit();
      if (found.length) problems.push(`${mode} end: ${found.slice(0, 4).join('; ')}`);
    }
  }
  removeEventListener('error', onError);
  removeEventListener('unhandledrejection', onError);
  return { problems, errors };
}

/** Every screen and button once, including a full win in each game. Spends and grants test coins. */
export async function flows() {
  const report = {};
  const errors = [];
  const onError = (e) => errors.push(String(e.message ?? e.reason));
  addEventListener('error', onError);
  addEventListener('unhandledrejection', onError);
  const click = (s) => $(s)?.click();
  const wallet = () => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => /wallet/i.test(k))) ?? '{}');
  const toMenu = async () => {
    $('#sheet').open && $('#sheet').close();
    if (!$('#table').hidden) { click('#quit'); await wait(400); click('#sheet [data-yes]'); await wait(2500); }
    if (!$('#result').hidden) { click('#result [data-act=home]'); await wait(400); }
  };
  const until = async (test, ms = 9000) => { for (let i = 0; i < ms / 100 && !test(); i++) await wait(100); return test(); };
  const result = () => !$('#result').hidden && $('#result h1')?.textContent;

  // Spider: one move away from the end, so the win, the cascade and the result screen all run.
  await toMenu();
  click('[data-mode=s]'); click('[data-act=solo]'); await wait(2500);
  let g = window.__dev.game();
  const run = (k) => Array.from({ length: 13 }, (_, i) => k * 13 + 12 - i);
  g.s = { stock: [], done: [0, 1, 2, 3, 4, 5, 6].map(run), t: [{ down: [], up: run(7).slice(0, 12) }, { down: [], up: [91] }, ...Array.from({ length: 8 }, () => ({ down: [], up: [] }))] };
  window.__dev.act({ from: 't1', to: 't0', n: 1 });
  await wait(1200);
  report.spiderFlying = [...document.querySelectorAll('#board .card')].filter((c) => c.style.zIndex === '900').length;
  await until(result);
  report.spider = result();

  // Tri Peaks: play the solver's line to the end.
  await toMenu();
  click('[data-mode=p]'); click('[data-act=solo]'); await wait(2500);
  g = window.__dev.game();
  for (const m of g.G.solve(g.s) ?? []) { if (g.over) break; window.__dev.act(m); await wait(40); }
  await until(result);
  report.peaks = result();

  // Gift, shop, rating.
  await toMenu();
  click('[data-act=gift]'); await wait(500);
  let before = wallet();
  click('#sheet [data-claim]'); click('#sheet [data-claim]'); await wait(600);
  report.gift = { coins: (wallet().coins ?? 0) - (before.coins ?? 0), open: $('#sheet').open };
  $('#sheet').open && $('#sheet').close();
  click('[data-act=shop]'); await wait(500);
  before = wallet();
  click('#sheet [data-buy=hint]'); await wait(300);
  report.shop = { spent: before.coins - wallet().coins, hints: wallet().hint - before.hint, stillOpen: $('#sheet').open };
  $('#sheet').close();
  click('[data-act=rating]'); await wait(1500);
  report.rating = { open: $('#sheet').open, text: $('#sheet').innerText.slice(0, 60).replace(/\n/g, ' ') };
  $('#sheet').close();

  // Duel: freeze three times at most, give up, replay the same deal.
  click('[data-mode=k]'); click('[data-act=duel]'); await wait(2800);
  g = window.__dev.game();
  before = wallet();
  click('#freeze'); click('#freeze'); await wait(200);
  report.freeze = { used: g.freezes.length, frozen: $('#rival').classList.contains('frozen') };
  click('#sheet [data-no]'); $('#sheet').open && $('#sheet').close();
  click('#quit'); await wait(300); click('#sheet [data-yes]'); await until(result);
  report.duel = result();
  click('#result [data-act=again]'); await wait(2500);
  report.again = { table: !$('#table').hidden, problems: audit() };
  await toMenu();

  // Tournament: entry is charged once even on a double tap.
  click('[data-act=tourney]'); await wait(500);
  before = wallet();
  click('#sheet [data-go]'); click('#sheet [data-go]'); await wait(2800);
  report.tourney = { charged: before.coins - wallet().coins, table: !$('#table').hidden };
  await toMenu();

  // Leaving a started solo game asks first.
  click('[data-mode=k]'); click('[data-act=solo]'); await wait(2500);
  const slot = document.querySelector('#board .card.playable');
  window.__dev.act({ from: 'd' }); await wait(400);
  click('#new'); await wait(400);
  report.confirmNew = $('#sheet').open;
  click('#sheet [data-no]'); click('#quit'); await wait(400);
  report.confirmQuit = $('#sheet').open;
  click('#sheet [data-yes]'); await wait(500);
  report.home = !$('#home').hidden;

  removeEventListener('error', onError);
  removeEventListener('unhandledrejection', onError);
  return { ...report, errors };
}
