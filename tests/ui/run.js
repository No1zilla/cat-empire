/**
 * Конвейер проверок интерфейса.
 *
 *   npm run test:cats                      собрать игру и проверить всё
 *   npm run test:cats -- --only=shop       только экраны и ходы, в id которых есть «shop»
 *   npm run test:cats -- --url=https://…   проверить выложенную версию
 *
 * На каждом экране находит все кнопки, жмёт каждую пальцем, снимает «до» и «после», сравнивает кадры и
 * состояние игры с ожиданием из scenes.js. Отчёт: tests/ui/out/index.html. Есть провалы — код выхода 1.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build } from 'vite';
import { SCENES, player, ruleFor } from './scenes.js';
import { MOVES } from './moves.js';
import { describe, nothing, samePicture } from './expect.js';
import { boot, probes, analyze, shrink } from './page.js';
import { writeReport } from './report.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`)) || '').split('=').slice(1).join('=') || fallback;
const OUT = path.resolve(arg('out', path.join(here, 'out')));
const only = arg('only', '');
const prebuilt = process.argv.includes('--no-build');
const workers = Number(arg('workers', 3));
const SIZE = { width: 410, height: Number(arg('height', 860)) };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg' };
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

async function serve() {
  const root = path.join(OUT, 'app');
  process.env.PLATFORM = 'vk';
  if (!prebuilt) await build({ logLevel: 'error', build: { outDir: root, emptyOutDir: true } });
  const server = http.createServer((req, res) => {
    const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
    if (!file.startsWith(root) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return { url: `http://127.0.0.1:${server.address().port}/`, stop: () => server.close() };
}

class Tester {
  constructor(browser, url, analyst) { Object.assign(this, { browser, url, analyst, errors: [] }); }

  /** Чистая страница с нужным сохранением, открытая на нужном экране. */
  async open(scene) {
    if (this.clean && this.scene === scene) {
      this.errors = [];
      await this.page.evaluate(() => window.__ui.reset());
    } else await this.start(scene);
    this.clean = false;
    if (scene.auto) await this.until((s) => s.windows.includes(scene.auto), `окно «${scene.auto}» не открылось само`);
    if (scene.before) await this.page.evaluate(scene.before);
    if (scene.open) await this.page.evaluate(`(async()=>{const game=window.game;await (${scene.open})})()`);
    if (scene.ready) await this.until((s) => s.texts.some((t) => t.includes(scene.ready)), `не появилось «${scene.ready}»`);
    await sleep(420);
    for (const name of scene.then || []) { await this.tap(name); await sleep(520); }
  }

  async start(scene) {
    await this.context?.close();
    this.errors = [];
    this.scene = scene;
    const world = { vk: true, random: 7, ...scene.world };
    this.context = await this.browser.newContext({ viewport: SIZE, hasTouch: true, isMobile: true, deviceScaleFactor: 1, locale: 'ru-RU' });
    await this.context.route(/telegram\.org|railway\.app|adsgram/, (r) => r.abort());
    await this.context.addInitScript(boot, { ...world, save: player(scene.save), now: Date.now() });
    this.page = await this.context.newPage();
    this.page.on('pageerror', (e) => this.errors.push(String(e.message).slice(0, 200)));
    this.page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) this.errors.push(m.text().slice(0, 200)); });
    this.cdp = await this.context.newCDPSession(this.page);
    const query = world.vk ? '?vk_app_id=54702054&vk_platform=mobile_android&vk_user_id=1' : '';
    await this.page.goto(this.url + query, { waitUntil: 'commit' });
    await this.ready();
  }

  async ready() {
    await this.page.waitForFunction(() => window.game?.autoMergeSystem && window.game._bootHooksRan, null, { timeout: 20000 });
    await this.page.evaluate(probes);
    if (!this.scene.live) await this.page.evaluate(() => window.__ui.calm());
    await sleep(350);
  }

  state() { return this.page.evaluate(() => window.__ui.state()); }

  async until(test, message, ms = 5000) {
    const end = Date.now() + ms;
    while (Date.now() < end) { if (test(await this.state())) return; await sleep(80); }
    throw new Error(message);
  }

  async shot() { return (await this.page.screenshot({ type: 'jpeg', quality: 88 })).toString('base64'); }

  async place(name) {
    const list = await this.page.evaluate(() => window.__ui.elements());
    const re = name instanceof RegExp ? name : name.startsWith('/') ? new RegExp(name.slice(1, -1)) : null;
    const el = list.find((e) => e.reach && (re ? re.test(e.name) : e.name === name));
    if (!el) throw new Error(`нет кнопки «${name}», есть: ${list.map((e) => e.name).join(' | ').slice(0, 300)}`);
    return [el.rect.x + el.rect.w / 2, el.rect.y + el.rect.h / 2];
  }

  touch(type, p) { return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] }); }

  async tapAt(p, hold = 45) { this.mark = { tap: p }; await this.touch('touchStart', p); await sleep(hold); await this.touch('touchEnd'); }
  async tap(name) { await this.tapAt(await this.place(name)); }
  async press(name, ms) { await this.tapAt(await this.place(name), ms); }
  cell(i) { return this.page.evaluate((n) => window.__ui.cell(n), i); }
  async tapCell(i) { await this.tapAt(await this.cell(i)); }
  async drag(a, b) {
    this.mark = { tap: a, path: [a, b] };
    await this.touch('touchStart', a);
    for (let i = 1; i <= 8; i++) { await this.touch('touchMove', [a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8]); await sleep(28); }
    await this.touch('touchEnd');
  }
  async dragCells(i, j) { await this.drag(await this.cell(i), await this.cell(j)); }
  async dragPoint(i, p) { await this.drag(await this.cell(i), p); }
  async swipeDeck(dx) { const [x, y] = await this.place(/^Карточка кота 8$/); await this.drag([x, y], [x + dx, y]); }
  async tapDom(selector) { const b = await this.page.locator(selector).first().boundingBox(); await this.tapAt([b.x + b.width / 2, b.y + b.height / 2]); }

  /** Телефон отнял у игры видеокарту и вернул. */
  async loseVideo() {
    await this.page.evaluate(() => { window.__video = window.game.app.renderer.gl.getExtension('WEBGL_lose_context'); window.__video.loseContext(); });
    await sleep(500);
    await this.page.evaluate(() => window.__video.restoreContext());
    await sleep(1200);
  }

  /** Первая карта косынки, которую игра разрешает переложить: в указанную точку или на её место. */
  async dragCard(point) {
    const move = await this.page.evaluate(() => {
      // Карта 0..51: масть = id / 13 (первые две красные), ранг = id % 13.
      const value = (n) => { const id = Number(n.dataset.id); return { r: id % 13, red: id < 26 }; };
      const mid = (n) => { const b = n.getBoundingClientRect(); return [b.x + b.width / 2, b.y + 14]; };
      const top = document.querySelector('.kl-slot[data-from="d"]').getBoundingClientRect().bottom;
      const cols = new Map();
      [...document.querySelectorAll('.kl-card.up')].forEach((n) => {
        const b = n.getBoundingClientRect();
        if (n.hidden || b.top < top) return;
        const x = Math.round(b.x);
        cols.set(x, [...(cols.get(x) || []), n].sort((a, c) => a.getBoundingClientRect().y - c.getBoundingClientRect().y));
      });
      for (const from of cols.values()) for (const to of cols.values()) {
        if (from === to) continue;
        const a = value(from[0]); const b = value(to.at(-1));
        if (a.red !== b.red && a.r === b.r - 1) return { from: mid(from[0]), to: [mid(to.at(-1))[0], mid(to.at(-1))[1] + 30] };
      }
      return null;
    });
    if (!move) throw new Error('в этом раскладе нет хода между столбцами');
    await this.drag(move.from, point || move.to);
  }

  sleep(ms) { this.mark = {}; return sleep(ms); }

  /** Действие с доказательствами: кадры, разница, вердикт. */
  async step(title, action, rule, options = {}) {
    const opts = Array.isArray(rule) ? { ...options, expect: rule } : { ...options, ...rule };
    const known = this.errors.length;
    this.mark = {};
    const before = await this.state();
    const shotA = await this.shot();
    const noise = [];
    // «Картинка такая же» требует знать весь размах дыхания котов, остальным хватает одного кадра.
    for (let i = 0; i < (opts.expect.includes(samePicture) ? 14 : 1); i++) { await sleep(120); noise.push(await this.shot()); }
    const frames = [];
    let filming = Boolean(opts.film);
    const camera = (async () => { while (filming && frames.length < 40) { frames.push(await this.shot()); await sleep(60); } })();
    let failure = '';
    let after = before;
    let px = { share: 0, box: null };
    const image = async () => { const shotB = await this.shot(); return this.analyst.evaluate(analyze, { before: shotA, noise, after: shotB, ...this.mark }); };
    const test = (e) => { try { return Boolean(e.test(before, after, px)); } catch { return false; } };
    let last = {};
    try {
      await action();
      if (opts.reload) { await sleep(1200); await this.ready(); }
      const pixelRule = opts.expect.some((e) => e.text.startsWith('картинка'));
      const end = Date.now() + (opts.wait || 2500);
      const still = opts.expect.includes(nothing);
      if (still) await sleep(600);
      for (;;) {
        after = await this.state();
        if (pixelRule) { last = await image(); px = last; }
        if (opts.expect.every(test) || Date.now() > end || still) break;
        await sleep(90);
      }
      await sleep(260);
    } catch (e) { failure = e.message.split('\n')[0]; }
    filming = false;
    await camera;
    last = await image();
    if (px.share < last.share) px = last;
    // Ничего не сохранилось и поверх просто открылось окно: следующему шагу хватит закрыть окна.
    const trace = (s) => JSON.stringify([s.gems, s.coins, s.cats, s.max, s.income, s.bought, s.saved]);
    this.clean = !failure && !this.scene.auto && !this.scene.world && !after.windows.some((w) => w.startsWith('HTML')) && !before.windows.some((w) => w.startsWith('HTML'))
      && before.windows.join() !== after.windows.join() && trace(before) === trace(after) && !after.server.some((q) => q !== '/state');
    const checks = opts.expect.map((e) => ({ text: e.text, ok: !failure && test(e) }));
    const errors = this.errors.slice(known);
    const broken = after.broken || [];
    if (broken.length) checks.push({ text: `битых картинок нет (${broken.join(', ')})`, ok: false });
    if (errors.length) checks.push({ text: `ошибок в игре нет: ${errors[0]}`, ok: false });
    if (failure) checks.push({ text: `действие выполнено: ${failure}`, ok: false });
    const strip = [];
    if (frames.length) for (let i = 0; i < 6; i++) strip.push(frames[Math.round(i * (frames.length - 1) / 5)]);
    return this.record({ title, ok: checks.every((c) => c.ok), checks, diff: describe(before, after, last), before: last.before, after: last.after, strip: await this.analyst.evaluate(shrink, strip) });
  }

  record(item) { this.results.push({ scene: this.scene.id, sceneTitle: this.scene.title, ...item }); return item; }
}

/** Геометрия кнопок: перекрыта, мала, подпись вылезла, вне экрана, наложилась на соседнюю. */
function inspect(list) {
  return list.map((e) => {
    const bad = [];
    const { x, y, w, h } = e.rect;
    if (!e.reach) bad.push('перекрыта: палец до неё не достаёт');
    if (x < -2 || y < -2 || x + w > SIZE.width + 2 || y + h > SIZE.height + 2) bad.push('выходит за край экрана');
    if (Math.min(w, h) < 26) bad.push(`мала для пальца: ${Math.round(w)}×${Math.round(h)}`);
    if (e.overflow) bad.push('подпись вылезает за кнопку');
    const twin = list.find((o) => o !== e && o.kind === e.kind && Math.min(x + w, o.rect.x + o.rect.w) - Math.max(x, o.rect.x) > 6 && Math.min(y + h, o.rect.y + o.rect.h) - Math.max(y, o.rect.y) > 6);
    if (twin) bad.push(`накладывается на «${twin.name}»`);
    return { ...e, bad };
  });
}

async function main() {
  const started = Date.now();
  fs.mkdirSync(OUT, { recursive: true });
  const remote = arg('url', '');
  const site = remote ? { url: remote, stop() {} } : await serve();
  const launch = { args: process.platform === 'darwin' ? ['--use-angle=metal'] : [] };
  const results = [];
  const maps = [];
  const pick = (s) => !only || only.split(',').some((o) => s.id.includes(o));
  const queue = [
    ...MOVES.filter(pick).map((move) => async (t) => { t.clean = false; await t.open(move); await move.run(t); t.clean = false; }),
    ...SCENES.filter(pick).map((scene) => async (t) => {
      await t.open(scene);
      let list = inspect(await t.page.evaluate(() => window.__ui.elements()));
      if (scene.only) list = list.filter((e) => scene.only.test(e.name));
      const map = await t.analyst.evaluate(analyze, { before: await t.shot(), boxes: list.map((e) => ({ ...e.rect, bad: e.bad.length > 0 })) });
      const missing = Object.keys(scene.rules).filter((k) => k !== '*' && !k.startsWith('/') && !k.startsWith('› ') && !scene.optional?.test(k) && !list.some((e) => ruleFor(scene, e.name) === scene.rules[k]));
      maps.push({ id: scene.id, title: scene.title, image: map.before, elements: list.map((e) => ({ name: e.name, off: e.off, bad: e.bad })), missing });
      if (!list.length) throw new Error('на экране не нашлось ни одной кнопки');
      list.forEach((e) => {
        const rule = ruleFor(scene, e.name);
        if (rule === null) return;
        const job = async (w) => {
          await w.open(scene);
          await w.step(`Нажать «${e.name}»`, () => (e.off ? w.tapAt([e.rect.x + e.rect.w / 2, e.rect.y + e.rect.h / 2]) : w.tap(e.name)), rule || [{ text: 'кнопка описана в tests/ui/scenes.js', test: () => false }]);
        };
        job.scene = scene;
        queue.push(job);
      });
    })
  ];
  let active = 0;
  await Promise.all(Array.from({ length: workers }, async () => {
    // Свой браузер каждому: в общем все ждут одну видеокарту.
    const browser = await chromium.launch(launch);
    const desk = await browser.newPage();
    const t = new Tester(browser, site.url, desk);
    t.results = results;
    while (queue.length || active) {
      // Сначала кнопки того экрана, что уже открыт.
      const near = t.clean ? queue.findIndex((q) => q.scene === t.scene) : -1;
      const job = near >= 0 ? queue.splice(near, 1)[0] : queue.shift();
      if (!job) { await sleep(50); continue; }
      active++;
      try { await job(t); } catch (e) {
        const image = await t.shot().then((b) => desk.evaluate(analyze, { before: b })).catch(() => ({}));
        t.record({ title: 'Открыть экран', ok: false, checks: [{ text: e.message.split('\n')[0], ok: false }], diff: t.errors.slice(0, 3), before: image.before, strip: [] });
      }
      active--;
    }
    await browser.close();
  }));
  site.stop();

  const order = [...MOVES, ...SCENES].map((s) => s.id);
  results.sort((a, b) => order.indexOf(a.scene) - order.indexOf(b.scene));
  maps.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const report = writeReport(OUT, { results, maps, seconds: Math.round((Date.now() - started) / 1000), url: remote || 'локальная сборка', size: SIZE });
  const failed = results.filter((r) => !r.ok);
  failed.forEach((r) => console.log(`✖ [${r.scene}] ${r.title}: ${r.checks.filter((c) => !c.ok).map((c) => c.text).join('; ')}`));
  maps.forEach((m) => { m.elements.filter((e) => e.bad.length).forEach((e) => console.log(`✖ [${m.id}] «${e.name}»: ${e.bad.join('; ')}`)); if (m.missing.length) console.log(`✖ [${m.id}] ожидались, но не нашлись: ${m.missing.join(' | ')}`); });
  console.log(`${report.failed ? '✖' : '✔'} Действий ${results.length}, прошло ${results.length - failed.length}. Кнопок ${report.buttons}, с огрехами вёрстки ${report.layout}. ${report.seconds} с. Отчёт: ${report.file}`);
  process.exit(report.failed ? 1 : 0);
}

await main();
