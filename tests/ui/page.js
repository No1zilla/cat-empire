/**
 * То, что живёт внутри страницы: поддельные VK и сервер, сохранение игрока и «щупы».
 * Функции уходят в браузер текстом, поэтому ничего снаружи не используют.
 */

/** До загрузки игры: сохранение, поддельный мост VK, поддельный сервер. */
export function boot({ save, random, vk, adFails, buyFails, now, sub }) {
  if (window.__ui || window.top !== window) return;
  const ui = { calls: [], server: [], vk, sub: sub || { active: false } };
  window.__ui = ui;

  // Одинаковые «случайности»: иначе расклад карт и колесо каждый раз новые.
  if (random) {
    let seed = random >>> 0;
    Math.random = () => {
      seed = (seed + 0x6d2b79f5) >>> 0;
      let t = seed;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  if (save && !sessionStorage.getItem('__keep')) {
    localStorage.clear();
    Object.entries(save).forEach(([k, v]) => localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)));
  }
  sessionStorage.setItem('__keep', '1');

  if (vk) {
    let order = 1000;
    const answers = {
      VKWebAppInit: () => ({ result: true }),
      VKWebAppGetConfig: () => ({ insets: { top: 0, bottom: 0, left: 0, right: 0 } }),
      VKWebAppGetUserInfo: () => ({ id: 1, first_name: 'Тест', last_name: 'Котов', photo_200: '' }),
      VKWebAppStorageGet: ({ keys = [] }) => ({ keys: keys.map((key) => ({ key, value: '' })) }),
      VKWebAppCheckNativeAds: () => ({ result: !adFails }),
      VKWebAppShowNativeAds: () => (adFails ? null : { result: true }),
      VKWebAppShowOrderBox: () => (buyFails ? null : { success: true, order_id: ++order }),
      // Окно подписки меняет то, что потом ответит поддельный сервер, — как уведомление VK.
      VKWebAppShowSubscriptionBox: ({ action }) => {
        if (buyFails) return null;
        ui.sub = action === 'create'
          ? { active: true, subscriptionId: '77', pendingCancel: false, nextBillTime: Math.floor(now / 1000) + 30 * 86400 }
          : { ...ui.sub, pendingCancel: action === 'cancel' };
        return { success: true, subscriptionId: '77' };
      },
      VKWebAppShowInviteBox: () => ({ success: true }),
      VKWebAppGetFriends: () => ({ users: [{ id: 2 }, { id: 3 }] }),
      VKWebAppShowWallPostBox: () => ({ post_id: 1 })
    };
    const names = ['VKWebAppInit', 'VKWebAppGetConfig', 'VKWebAppGetUserInfo', 'VKWebAppStorageGet', 'VKWebAppStorageSet',
      'VKWebAppCheckNativeAds', 'VKWebAppShowNativeAds', 'VKWebAppShowOrderBox', 'VKWebAppShowSubscriptionBox', 'VKWebAppShowInviteBox', 'VKWebAppShare',
      'VKWebAppShowWallPostBox', 'VKWebAppShowLeaderBoardBox', 'VKWebAppShowStoryBox', 'VKWebAppGetFriends', 'VKWebAppJoinGroup',
      'VKWebAppAllowNotifications', 'VKWebAppAddToFavorites', 'VKWebAppTapticImpactOccurred', 'VKWebAppTrackEvent',
      'VKWebAppSetViewSettings', 'VKWebAppCheckBannerAd', 'VKWebAppShowBannerAd', 'VKWebAppHideBannerAd'];
    window.AndroidBridge = Object.fromEntries(names.map((name) => [name, (raw) => {
      const params = JSON.parse(raw || '{}');
      const { request_id, ...rest } = params;
      ui.calls.push({ name, params: rest });
      const data = answers[name] ? answers[name](params) : { result: true };
      const detail = data
        ? { type: `${name}Result`, data: { ...data, request_id } }
        : { type: `${name}Failed`, data: { error_type: 'client_error', error_data: { error_code: 4, error_reason: 'User denied' }, request_id } };
      setTimeout(() => window.dispatchEvent(new CustomEvent('VKWebAppEvent', { detail })), 20);
    }]));
  }

  // Сервер подменяем целиком: проверки не должны трогать настоящих игроков и статистику.
  const names = ['Котофей', 'Мурка', 'Барсик', 'Очень длинное имя игрока двора', 'Рыжик', 'Снежок', 'Пушок'];
  const pride = {
    name: 'Храбрые Усы', emblem: 2, rank: 2, total: 65400,
    members: names.map((name, i) => ({ id: i + 1, name, me: i === 0, level: 15 - i, score: 9000 - i * 800, gifted: i === 2 })),
    chat: [{ me: false, name: 'Мурка', phrase: 0 }, { me: true, name: '', phrase: 2 }]
  };
  const yard = {
    week: Math.floor((now / 864e5 + 3) / 7), endsAt: now + 3 * 864e5, gifts: 2, me: { rank: 3 }, lastWeek: { rank: 4, reward: 30 },
    top: names.map((name, i) => ({ rank: i + 1, me: i === 2, name, score: 98000 - i * 9100 })),
    prides: [1, 2, 3, 4, 5].map((id) => ({ id, name: `Мягкие Лапы ${id}`, members: id === 2 ? 30 : id * 4, total: 5400 * id })),
    pride: null
  };
  // Турнир косынки: имена выдуманные.
  const cup = {
    week: Math.floor((now - Date.UTC(1970, 0, 4, 21)) / (7 * 864e5)), endsAt: yard.endsAt, me: { rank: 24, score: 450 }, lastWeek: { rank: 3, reward: 30 },
    top: Array.from({ length: 20 }, (_, i) => ({ rank: i + 1, me: false, name: names[(i + 1) % 7], avatar: '', score: 5200 - i * 210 }))
  };
  ui.cup = cup;
  ui.yard = yard;
  ui.pride = pride;
  const answer = (path, body) => {
    if (path.startsWith('/klondike/')) {
      if (ui.cupOffline) return null;
      if (path === '/klondike/state') return cup;
      if (path === '/klondike/score') return { ok: true, score: body.score };
      const { reward = 0, rank = 0 } = cup.lastWeek || {};
      cup.lastWeek = null;
      return { ok: true, reward, rank };
    }
    if (path === '/state') return yard;
    if (path.startsWith('/empire')) return { ok: true, empire: { name: 'Мурка', level: 12, grid: Array.from({ length: 14 }, (_, i) => ({ slotIndex: i, catLevel: i + 1 })) } };
    if (path === '/pride/create' || path === '/pride/join') { yard.pride = pride; return { ok: true }; }
    if (path === '/pride/leave') { yard.pride = null; return { ok: true }; }
    if (path === '/gifts/claim') { const count = yard.gifts; yard.gifts = 0; return { ok: true, count }; }
    if (path === '/reward/claim') { yard.lastWeek = null; return { ok: true, reward: 30 }; }
    if (path === '/friends/gift') return { ok: true, count: body.to?.length || 0 };
    if (path === '/chat') { pride.chat.push({ me: true, name: '', phrase: body.phrase }); return { ok: true }; }
    return { ok: true };
  };
  const real = window.fetch.bind(window);
  window.fetch = async (input, options = {}) => {
    const url = String(input?.url || input);
    const json = (data) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
    if (url.includes('/social/')) {
      const path = url.split('/social')[1];
      const body = options.body ? JSON.parse(options.body) : {};
      ui.server.push({ path: path.split('?')[0], body });
      const data = answer(path, body);
      return data ? json(data) : new Response('', { status: 503 });
    }
    if (url.includes('/api/subscription')) return json({ ok: true, ...ui.sub });
    if (url.includes('/leaderboard')) {
      return json({ leaderboard: names.map((name, i) => ({ rank: i + 1, name, maxCatLevel: 15 - i, coins: 1e6 - i, vkId: String(100 + i) })), me: null });
    }
    if (/\/api\/|railway/.test(url)) return json({ ok: false });
    return real(input, options);
  };
  navigator.sendBeacon = () => true;
}

/** Щупы: список живых элементов и снимок состояния. Ставятся после загрузки игры. */
export function probes() {
  const { game } = window;
  const { stage } = game.app;
  const canvas = document.querySelector('canvas');
  const k = () => canvas.getBoundingClientRect().width / game.app.screen.width;
  const isText = (c) => typeof c.text === 'string' && c.style;
  const shown = (c) => c.visible && c.alpha > 0.02 && !c.destroyed;
  const isWindow = (c) => c.panelH > 0;
  const base = { stage: new Set(stage.children), game: new Set(game.gameContainer.children) };

  const walk = (c, visit) => {
    if (!shown(c)) return;
    if (visit(c) === false) return;
    [...c.children].forEach((x) => walk(x, visit));
  };
  const textsIn = (c, out = []) => { walk(c, (x) => { if (isText(x) && x.text.trim()) out.push(x.text.trim()); }); return out; };
  const toCss = (x, y) => { const r = canvas.getBoundingClientRect(); return [r.left + x * k(), r.top + y * k()]; };

  const rectOf = (c) => {
    const h = c.hitArea;
    let box;
    if (h && h.width) box = [c.toGlobal({ x: h.x, y: h.y }), c.toGlobal({ x: h.x + h.width, y: h.y + h.height })];
    else { const b = c.getBounds(); box = [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y + b.height }]; }
    const [x1, y1] = toCss(box[0].x, box[0].y);
    const [x2, y2] = toCss(box[1].x, box[1].y);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  const owner = (c) => {
    let top = c;
    for (let p = c; p && p !== stage; p = p.parent) { if (isWindow(p)) return p; top = p === game.gameContainer ? top : p; }
    return top;
  };
  const masked = (c) => { for (let p = c; p; p = p.parent) if (p.mask) return true; return false; };
  const nameOf = (c) => {
    if (c.label) return c.label;
    const own = textsIn(c).join(' ') || '(без подписи)';
    // «25 голосов» в лавке пять раз: добавляем название товара из той же строки.
    const p = c.parent;
    const inContent = p && p.parent && [...(p.parent.children || [])].length && !isWindow(owner(c) === p ? p : p.parent) && p !== owner(c).content && p !== owner(c);
    if (inContent && p.children.filter((x) => x.cursor === 'pointer' || x.cursor === 'default').length <= 2) {
      const title = p.children.find((x) => isText(x) && x.text.trim());
      if (title) return `${title.text.trim()} › ${own}`;
    }
    return own;
  };

  const pixi = () => {
    const boundary = game.app.renderer.events.rootBoundary;
    boundary.rootTarget = stage; // Pixi ставит его только при первом касании
    const list = [];
    walk(stage, (c) => {
      if (c.level && c.slotIndex !== undefined) return false; // коты на поле: их проверяют ходы
      const live = c.eventMode === 'static' && (c.cursor === 'pointer' || c.cursor === 'default') && !isWindow(c) && c !== stage && c !== game.grid;
      if (!live) return c.interactiveChildren !== false;
      const r = rectOf(c);
      if (r.w < 1 || r.h < 1) return false;
      const canvasBox = canvas.getBoundingClientRect();
      const hit = boundary.hitTest((r.x + r.w / 2 - canvasBox.left) / k(), (r.y + r.h / 2 - canvasBox.top) / k());
      let reach = false;
      for (let p = hit; p; p = p.parent) if (p === c) reach = true;
      const overflow = c.children.some((t) => {
        if (!isText(t)) return false;
        const b = t.getBounds();
        const [x1] = toCss(b.x, 0); const [x2] = toCss(b.x + b.width, 0);
        return x1 < r.x - 3 || x2 > r.x + r.w + 3;
      });
      list.push({ kind: 'canvas', name: nameOf(c), rect: r, reach, off: c.cursor === 'default', masked: masked(c), own: owner(c), overflow });
      return c.interactiveChildren !== false;
    });
    const fronts = new Set(list.filter((e) => e.reach).map((e) => e.own));
    return list.filter((e) => e.reach || (fronts.has(e.own) && !e.masked)).map(({ own, ...e }) => e);
  };

  const dom = () => {
    const root = document.querySelector('.mg-root');
    if (!root) return null;
    const veil = root.querySelector('.mg-veil');
    return [...(veil || root).querySelectorAll('button')].map((b) => {
      const r = b.getBoundingClientRect();
      const words = [...b.childNodes].map((n) => (n.tagName === 'IMG' ? (n.alt === 'билет' ? 'билет' : 'руб.') : n.textContent)).join(' ').replace(/\s+/g, ' ').trim();
      const tile = b.closest('.mg-tile, .mg-backitem');
      const title = tile && tile.querySelector('h2, small');
      const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return {
        kind: 'html', name: words === '‹' ? 'Назад' : title ? `${title.textContent} › ${words}` : words,
        rect: { x: r.x, y: r.y, w: r.width, h: r.height }, reach: Boolean(at && (at === b || b.contains(at))),
        off: b.disabled, overflow: b.scrollWidth > b.clientWidth + 2
      };
    });
  };

  const numbered = (list) => {
    const seen = {};
    return list.map((e) => { seen[e.name] = (seen[e.name] || 0) + 1; return seen[e.name] > 1 ? { ...e, name: `${e.name} #${seen[e.name]}` } : e; });
  };

  Object.assign(window.__ui, {
    elements: () => numbered(dom() || pixi()),
    find: (name) => numbered(dom() || pixi()).find((e) => e.name === name) || null,
    cell: (i) => { const at = game.grid.toGlobal({ x: 4 + (i % 5) * 81 + 38, y: 4 + Math.floor(i / 5) * 81 + 38 }); return toCss(at.x, at.y); },
    state: () => {
      const root = document.querySelector('.mg-root');
      const windows = [];
      walk(stage, (c) => { if (isWindow(c)) windows.push(c.title); });
      return {
        coins: Math.round(game.economy.coins), gems: game.economy.gems, income: game.economy.incomePerSecond,
        max: game.maxCatLevel, bought: game.economy.totalCatsBought, merges: game.economy.totalMerges,
        cats: game.grid.slots.map((c) => (c ? c.level : 0)),
        windows: root ? [...windows, `HTML: ${root.querySelector('h1').textContent}`] : windows,
        texts: [...textsIn(stage), ...(root ? root.innerText.split('\n').map((s) => s.trim()).filter(Boolean) : [])],
        calls: window.__ui.calls.map((c) => `${c.name} ${JSON.stringify(c.params)}`), server: window.__ui.server.map((s) => s.path),
        saved: Object.fromEntries(['cat_empire_vault_v1', 'cat_empire_meta_v1', 'cat_empire_quests_v1', 'cat_empire_daily_v1', 'cat_empire_sound_muted', 'cat_empire_booster_expires_at', 'cat_empire_mg_k', 'cat_empire_mg_d'].map((x) => [x, localStorage.getItem(x)])),
        broken: [...document.images].filter((i) => i.complete && !i.naturalWidth).map((i) => i.src.split('/').pop())
      };
    },
    /** Закрыть всё, что открылось поверх, не перезапуская игру. */
    reset: () => {
      [[stage, base.stage], [game.gameContainer, base.game]].forEach(([box, keep]) => box.children.filter((c) => !keep.has(c)).forEach((c) => c.destroy({ children: true })));
      document.querySelectorAll('.mg-root').forEach((e) => e.remove());
      game._mainMenuInstance = null;
      game.hud?.showMenuOverlay();
      window.__ui.calls.length = 0;
      window.__ui.server.length = 0;
    },
    calm: () => {
      game.app.ticker.maxFPS = 20; // несколько браузеров сразу: не жжём видеокарту зря
      game.economy.stopTicker?.();
      if (game._floatingInterval) { clearInterval(game._floatingInterval); game._floatingInterval = null; }
    }
  });
}

/** Страница-аналитик: сравнивает кадры и рисует пометки. noise — ещё кадры «до», чтобы отсеять анимацию. */
export async function analyze({ before, noise, after, tap, path, boxes }) {
  const load = async (b64) => createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob());
  const pixels = (img) => { const c = new OffscreenCanvas(img.width, img.height); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); return x.getImageData(0, 0, img.width, img.height).data; };
  const A = await load(before);
  const { width: W, height: H } = A;
  const S = 6;
  const cols = Math.ceil(W / S);
  const rows = Math.ceil(H / S);
  const blocks = (p, q) => {
    const hits = new Uint16Array(cols * rows);
    for (let i = 0; i < p.length; i += 4) {
      const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2]));
      if (d > 34) { const n = i / 4; hits[Math.floor(Math.floor(n / W) / S) * cols + Math.floor((n % W) / S)]++; }
    }
    return hits;
  };
  const out = {};
  const draw = async (img, paint) => {
    const c = new OffscreenCanvas(W, H);
    const x = c.getContext('2d');
    x.drawImage(img, 0, 0);
    paint(x);
    const blob = await c.convertToBlob({ type: 'image/webp', quality: 0.62 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
    return btoa(s);
  };
  const line = (x, color, width, run) => { [['#fff', width + 3], [color, width]].forEach(([c, w]) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); run(); x.stroke(); }); };

  if (after) {
    const B = await load(after);
    const a = pixels(A);
    const moving = new Uint16Array(cols * rows);
    for (const frame of [noise].flat().filter(Boolean)) blocks(a, pixels(await load(frame))).forEach((n, i) => { moving[i] = Math.max(moving[i], n); });
    const diff = blocks(a, pixels(B));
    let changed = 0; let x1 = cols; let y1 = rows; let x2 = -1; let y2 = -1;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (diff[r * cols + c] < 3) continue;
      let busy = false;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if (moving[(r + dr) * cols + c + dc] > 2) busy = true;
      if (busy) continue;
      changed++; x1 = Math.min(x1, c); y1 = Math.min(y1, r); x2 = Math.max(x2, c); y2 = Math.max(y2, r);
    }
    out.share = changed / (cols * rows);
    out.box = x2 >= 0 ? { x: x1 * S, y: y1 * S, w: (x2 - x1 + 1) * S, h: (y2 - y1 + 1) * S } : null;
    out.after = await draw(B, (x) => { if (out.box && out.share < 0.6) line(x, '#18b85a', 3, () => x.roundRect(out.box.x, out.box.y, out.box.w, out.box.h, 8)); });
  }
  out.before = await draw(A, (x) => {
    (boxes || []).forEach((b, i) => {
      line(x, b.bad ? '#e02020' : '#1689ff', 2, () => x.roundRect(b.x, b.y, b.w, b.h, 6));
      x.fillStyle = b.bad ? '#e02020' : '#1689ff'; x.beginPath(); x.arc(b.x + 9, b.y + 9, 10, 0, 7); x.fill();
      x.fillStyle = '#fff'; x.font = 'bold 12px sans-serif'; x.textAlign = 'center'; x.fillText(String(i + 1), b.x + 9, b.y + 13);
    });
    if (path) line(x, '#ff2d55', 4, () => { x.moveTo(...path[0]); path.slice(1).forEach((p) => x.lineTo(...p)); });
    if (tap) { x.fillStyle = 'rgba(255,45,85,.35)'; x.beginPath(); x.arc(...tap, 20, 0, 7); x.fill(); line(x, '#ff2d55', 4, () => x.arc(...tap, 20, 0, 7)); }
  });
  return out;
}

/** Кадры движения уменьшаем: в отчёте они идут полоской. */
export async function shrink(list) {
  return Promise.all(list.map(async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${b64}`)).blob(), { resizeWidth: 205, resizeQuality: 'medium' });
    const c = new OffscreenCanvas(img.width, img.height);
    c.getContext('2d').drawImage(img, 0, 0);
    const buf = new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.6 })).arrayBuffer());
    return btoa(buf.reduce((s, n) => s + String.fromCharCode(n), ''));
  }));
}
