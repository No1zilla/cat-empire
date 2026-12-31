/**
 * Стол косынки, перенесён из приложения solitaire: каждая карта — один постоянный элемент,
 * который переезжает туда, где его ждёт раскладка. Отсюда раздача, ходы, перевороты и отмена
 * в движении. Фигуры на картах и рубашки — свои, котиковые.
 */
import { cardBack, catArt } from './shell.js';
import './klondikeBoard.css';
import { apply, bestTarget, picked, rankOf, suitOf } from '../../game/minigames/patience/engine.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUIT_NAMES = ['червей', 'бубен', 'треф', 'пик'];
const SUIT_PATHS = [
  '<path d="M50 90C20 68 4 50 4 30 4 16 15 7 28 7c10 0 18 6 22 15 4-9 12-15 22-15 13 0 24 9 24 23 0 20-16 38-46 60z"/>',
  '<path d="M50 3C62 22 74 37 89 50 74 63 62 78 50 97 38 78 26 63 11 50 26 37 38 22 50 3z"/>',
  '<circle cx="50" cy="27" r="22"/><circle cx="27" cy="59" r="22"/><circle cx="73" cy="59" r="22"/><path d="M45 45h10v14c0 18 4 29 15 37H30c11-8 15-19 15-37z"/>',
  '<path d="M50 4c12 20 45 37 45 61 0 15-11 23-23 23-9 0-16-5-19-12 0 9 4 16 15 21H32c11-5 15-12 15-21-3 7-10 12-19 12C16 88 5 80 5 65 5 41 38 24 50 4z"/>'
];
/** Фигуры — коты самой игры. */
const FACE_CATS = { 10: 9, 11: 14, 12: 15 };

/** Градиенты и масти, общие для всех карт стола. */
const DEFS = `<defs>
  <linearGradient id="kl-paper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffefa"/><stop offset="1" stop-color="#efe4cc"/></linearGradient>
  <linearGradient id="kl-gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b8"/><stop offset=".5" stop-color="#eab944"/><stop offset="1" stop-color="#a8731b"/></linearGradient>
  <linearGradient id="kl-red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8354a"/><stop offset="1" stop-color="#a10b27"/></linearGradient>
  <linearGradient id="kl-ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4a6b"/><stop offset="1" stop-color="#101728"/></linearGradient>
  ${SUIT_PATHS.map((p, i) => `<symbol id="kl-suit${i}" viewBox="0 0 100 100">${p}</symbol>`).join('')}
</defs>`;

const suit = (i, attrs) => `<use href="#kl-suit${i}" ${attrs}/>`;

/** Лицо карты 100×145: крупный индекс сверху (читается в веере), ниже масть или кот. */
function faceSvg(rank, s) {
  const color = s < 2 ? '#c4101f' : '#14141c';
  const fill = s < 2 ? 'url(#kl-red)' : 'url(#kl-ink)';
  const index = `<text x="${rank === 9 ? 4 : 8}" y="36" font-size="40" font-weight="800" font-family="Georgia, 'Noto Serif', serif"
    letter-spacing="${rank === 9 ? -5 : 0}" fill="${color}">${RANKS[rank]}</text>${suit(s, `x="62" y="8" width="30" height="30" fill="${fill}"`)}`;
  let art = suit(s, `x="17" y="61" width="66" height="70" fill="${fill}"`);
  if (rank === 0) {
    art = `<circle cx="50" cy="94" r="40" fill="none" stroke="url(#kl-gold)" stroke-width="2.6"/>
      <circle cx="50" cy="94" r="35" fill="none" stroke="url(#kl-gold)" stroke-width=".9" stroke-dasharray="1.5 3"/>
      ${suit(s, `x="24" y="68" width="52" height="52" fill="${fill}"`)}`;
  }
  if (FACE_CATS[rank]) {
    art = `<image href="${catArt(FACE_CATS[rank])}" x="7" y="43" width="86" height="96" preserveAspectRatio="xMidYMax meet"/>
      <rect x="7" y="43" width="86" height="96" rx="3" fill="none" stroke="url(#kl-gold)" stroke-width="2.6"/>`;
  }
  return `<svg viewBox="0 0 100 145" preserveAspectRatio="none"><rect x=".7" y=".7" width="98.6" height="143.6" rx="9" fill="url(#kl-paper)" stroke="#a8874a" stroke-width="1.4"/><rect x="3.5" y="3.5" width="93" height="138" rx="6.5" fill="none" stroke="#c9a45a" stroke-opacity=".55" stroke-width=".8"/>${index}${art}</svg>`;
}

/** Вертикальные шаги колонки; длинная сжимается, чтобы не уезжать со стола. */
function fit(downs, ups, ch, room) {
  let down = ch * 0.2;
  let up = ch * 0.42;
  const need = downs * down + Math.max(0, ups - 1) * up + ch;
  if (need > room) {
    const k = Math.max(0.12, (room - ch) / (need - ch));
    down *= k;
    up *= k;
  }
  return { down, up };
}

/** Где на столе width×height лежит каждая карта. */
function layout(s, width, height) {
  const gap = Math.max(2, Math.round(Math.min(width, 640) * 0.012));
  const cw = Math.min(96, (width - gap * 8) / 7, height / 5.5);
  const ch = cw * 1.45;
  const left = (width - (7 * cw + 6 * gap)) / 2;
  const x = (i) => left + i * (cw + gap);
  const cards = [];
  const slots = [];
  const zones = [];
  const top = gap;

  for (let i = 0; i < 4; i++) {
    slots.push({ x: x(i), y: top, label: i, kind: 'suit' });
    zones.push({ to: 'f', x: x(i), y: top, w: cw, h: ch });
    s.f[i].forEach((id, k) => cards.push({ id, x: x(i), y: top, z: k + 1, up: true, from: k === s.f[i].length - 1 ? `f${i}` : null, n: 1 }));
  }
  s.waste.forEach((id, k) => {
    const depth = s.waste.length - 1 - k;
    // Верхняя лежит на месте стопки, две старые выглядывают слева и не лезут под колоду.
    const shift = -Math.min(depth, 2);
    cards.push({ id, x: x(5) + shift * cw * 0.34, y: top, z: k + 1, up: true, from: depth === 0 ? 'w' : null, n: 1 });
  });
  slots.push({ x: x(6), y: top, kind: s.waste.length ? 'recycle' : 'empty', from: 'd' });
  s.stock.forEach((id, k) => {
    const lift = Math.min(3, Math.floor(k / 6));
    cards.push({ id, x: x(6), y: top - lift, z: k + 1, up: false, from: 'd', n: 1, count: k === s.stock.length - 1 ? s.stock.length : 0 });
  });

  const y0 = top + ch + gap * 3;
  s.t.forEach((col, i) => {
    slots.push({ x: x(i), y: y0, kind: 'king' });
    zones.push({ to: `t${i}`, x: x(i), y: y0, w: cw, h: height - y0 });
    const { down, up } = fit(col.down.length, col.up.length, ch, height - y0);
    let y = y0;
    col.down.forEach((id, k) => {
      cards.push({ id, x: x(i), y, z: k + 1, up: false, from: null });
      y += down;
    });
    col.up.forEach((id, k) => {
      cards.push({ id, x: x(i), y, z: col.down.length + k + 1, up: true, from: `t${i}`, n: col.up.length - k });
      y += up;
    });
  });
  return { cw, ch, cards, slots, zones };
}

/**
 * @param {(move: object) => boolean} onMove сделать ход; false — не принят.
 * @param {() => void} onDead касание карты, которой пока некуда.
 */
export function createBoard(onMove, onDead) {
  const root = document.createElement('div');
  root.className = 'kl-board';
  const els = new Map();
  const meta = new Map();
  let state = null;
  let plan = null;
  let press = null;
  let slotLayer = null;
  let size = '';

  const face = (el, up, animate) => {
    if (el.classList.contains('up') === up) return;
    el.classList.toggle('up', up);
    const inner = el.firstChild;
    inner.classList.remove('turn', 'shake');
    if (!animate) return;
    inner.offsetWidth; // перезапустить анимацию
    inner.classList.add('turn');
  };

  const unhint = () => root.querySelectorAll('.hinted').forEach((el) => el.classList.remove('hinted'));

  const renderSlots = () => {
    slotLayer.replaceChildren(...plan.slots.map((slot) => {
      const el = document.createElement('div');
      el.className = `kl-slot ${slot.kind}`;
      el.at = `translate(${slot.x}px, ${slot.y}px)`;
      el.style.transform = el.at;
      if (slot.from) el.dataset.from = slot.from;
      if (slot.kind === 'suit') el.innerHTML = `<b>A</b><svg viewBox="0 0 100 100">${suit(slot.label, '')}</svg>`;
      if (slot.kind === 'king') el.textContent = 'K';
      if (slot.kind === 'recycle') el.textContent = '↻';
      return el;
    }));
  };

  function render(next, { deal = false, instant = false } = {}) {
    const moved = state && state !== next;
    // Стол поменялся под удерживаемой картой (отмена вторым пальцем) — отпустить её.
    if (moved && press) drop();
    state = next;
    if (moved) unhint();
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width) return;
    size = `${width}x${height}`;
    plan = layout(next, width, height);
    root.style.setProperty('--cw', `${plan.cw}px`);
    root.style.setProperty('--ch', `${plan.ch}px`);
    renderSlots();

    meta.clear();
    const order = [...plan.cards].sort((a, b) => a.y - b.y || a.x - b.x);
    order.forEach((c) => meta.set(c.id, c));
    // Тень отбрасывают только две верхние карты стопки: двадцать в одной точке дают чёрную рамку.
    const piles = new Map();
    plan.cards.forEach((c) => piles.set(`${c.x},${c.y}`, [...(piles.get(`${c.x},${c.y}`) ?? []), c.z].sort((a, b) => b - a).slice(0, 2)));

    let i = 0;
    order.forEach((c) => {
      const el = els.get(c.id);
      const to = `translate(${c.x}px, ${c.y}px)`;
      // Сравниваем с тем, что просили в прошлый раз: браузер округляет значение в style.
      const changed = el.at !== to;
      el.at = to;
      const delay = deal && c.from !== 'd' ? i++ * 18 : 0;
      el.style.transition = instant ? 'none' : '';
      el.style.transitionDelay = `${delay}ms`;
      el.hidden = false;
      clearTimeout(el.reveal);
      if (deal && c.up) {
        // Летит рубашкой вверх и переворачивается на месте.
        el.reveal = setTimeout(() => face(el, true, true), delay + 220);
      } else face(el, c.up, !instant);
      el.classList.toggle('playable', Boolean(c.from));
      el.classList.toggle('buried', c.z < piles.get(`${c.x},${c.y}`).at(-1));
      el.querySelector('em').textContent = c.count || '';
      // Летящая карта идёт поверх всех, потом ложится в свою стопку.
      clearTimeout(el.settle);
      if (changed && (moved || deal) && !instant) {
        el.style.zIndex = 500 + c.z;
        el.settle = setTimeout(() => { el.style.zIndex = c.z; }, 260 + delay);
      } else el.style.zIndex = c.z;
      el.style.transform = to;
    });
    els.forEach((el, id) => { if (!meta.has(id)) el.hidden = true; });
  }

  function drop() {
    press?.cards?.forEach(({ el }) => {
      el.classList.remove('lifted');
      el.style.transition = '';
    });
    press = null;
    window.removeEventListener('pointermove', drag);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', cancel);
  }

  function drag(e) {
    const p = press;
    if (!p || p.id !== e.pointerId || p.meta.from === 'd') return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.cards) {
      if (Math.hypot(dx, dy) < 8) return;
      p.cards = picked(state, p.meta.from, p.meta.n).map((id) => ({ el: els.get(id), at: meta.get(id) }));
      p.cards.forEach(({ el }, k) => {
        clearTimeout(el.settle);
        el.style.transition = 'none';
        el.style.zIndex = 900 + k;
        el.classList.add('lifted');
      });
    }
    p.cards.forEach(({ el, at }) => { el.style.transform = `translate(${at.x + dx}px, ${at.y + dy}px)`; });
    p.dx = dx;
    p.dy = dy;
  }

  /** Зона, на которую тащимая карта заехала сильнее всего. */
  function dropTarget({ meta: from, cards, dx = 0, dy = 0 }) {
    const { cw, ch, zones } = plan;
    const left = cards[0].at.x + dx;
    const top = cards[0].at.y + dy;
    let to = null;
    let area = cw * ch * 0.15;
    zones.forEach((z) => {
      const w = Math.min(left + cw, z.x + z.w) - Math.max(left, z.x);
      const h = Math.min(top + ch, z.y + z.h) - Math.max(top, z.y);
      if (w > 0 && h > 0 && w * h > area) [to, area] = [z.to, w * h];
    });
    return to ? { from: from.from, to, n: from.n } : null;
  }

  function shake(from, n) {
    const card = [...meta.values()].filter((c) => c.from === from && (c.n ?? 1) === n).at(-1);
    if (!card) return;
    const inner = els.get(card.id).firstChild;
    inner.classList.remove('shake', 'turn');
    inner.offsetWidth;
    inner.classList.add('shake');
  }

  function end(e, cancelled) {
    const p = press;
    if (!p || p.id !== e.pointerId) return;
    drop();
    const { from, n = 1 } = p.meta;
    let move = null;
    if (!cancelled) {
      if (p.cards?.length) move = dropTarget(p);
      else if (from === 'd') move = { from };
      else {
        const to = bestTarget(state, from, n);
        move = to ? { from, to, n } : null;
      }
    }
    if (move && apply(state, move) && onMove(move)) return;
    render(state);
    if (!cancelled && !p.cards) {
      shake(from, n);
      if (from !== 'd') onDead?.();
    }
  }
  const release = (e) => end(e, false);
  const cancel = (e) => end(e, true);

  root.addEventListener('pointerdown', (e) => {
    if (press || !state || e.button > 0) return;
    const card = e.target.closest('.kl-card');
    const hit = card ? meta.get(Number(card.dataset.id)) : { from: e.target.closest('.kl-slot')?.dataset.from };
    if (!hit?.from) return;
    press = { meta: hit, id: e.pointerId, x: e.clientX, y: e.clientY, cards: null };
    window.addEventListener('pointermove', drag);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', cancel);
  });
  // После касания браузер шлёт ещё и click — он попал бы в окно, которое ход только что открыл.
  root.addEventListener('touchend', (e) => e.cancelable && e.preventDefault());
  new ResizeObserver(() => {
    if (state && size !== `${root.clientWidth}x${root.clientHeight}`) render(state, { instant: true });
  }).observe(root);

  return {
    root,
    render: (next) => render(next),

    /** Разложить новый стол из колоды. Вызывать, когда root уже на странице. */
    start(next) {
      drop();
      state = null;
      root.replaceChildren();
      els.clear();
      root.insertAdjacentHTML('beforeend', `<svg class="kl-defs" aria-hidden="true">${DEFS}</svg>`);
      slotLayer = document.createElement('div');
      root.append(slotLayer);
      // Раздаём из того места, где лежит колода.
      const deck = root.clientWidth ? layout(next, root.clientWidth, root.clientHeight).cards.find((c) => c.from === 'd') : null;
      for (let id = 0; id < 52; id++) {
        const el = document.createElement('div');
        el.className = 'kl-card';
        el.dataset.id = id;
        el.innerHTML = `<div class="kl-flip"><div class="kl-front" aria-label="${RANKS[rankOf(id)]} ${SUIT_NAMES[suitOf(id)]}">${faceSvg(rankOf(id), suitOf(id))}</div><div class="kl-back"></div></div><em></em>`;
        el.querySelector('.kl-back').append(cardBack());
        el.style.transition = 'none';
        el.style.transform = `translate(${deck?.x ?? 0}px, ${deck?.y ?? 0}px)`;
        els.set(id, el);
        root.append(el);
      }
      root.offsetWidth; // зафиксировать начальное положение до анимации
      render(next, { deal: true });
    },

    /** Подсветить ход до следующего. */
    hint(move) {
      unhint();
      const glow = (el) => el?.classList.add('hinted');
      const source = [...meta.values()].filter((c) => c.from === move.from && (c.n ?? 1) === (move.n || 1)).at(-1);
      if (move.from === 'd' && !source) glow(slotLayer.querySelector('[data-from="d"]'));
      else if (source) glow(els.get(source.id));
      // У четырёх мастей одно имя зоны; нужную выбирает масть карты.
      const zones = plan.zones.filter((z) => z.to === move.to);
      const zone = move.to === 'f' && source ? zones[suitOf(source.id)] : zones[0];
      if (!zone) return;
      const last = plan.cards.filter((c) => Math.abs(c.x - zone.x) < 1 && c.y >= zone.y - 4 && c.y < zone.y + zone.h).sort((a, b) => a.z - b.z).at(-1);
      glow(last ? els.get(last.id) : [...slotLayer.children].find((el) => el.at === `translate(${zone.x}px, ${zone.y}px)`));
    },

    /** Классический финал: карты спрыгивают со стопок. */
    async cascade(count = 24) {
      if (!plan || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const width = root.clientWidth;
      const height = root.clientHeight;
      const { cw, ch } = plan;
      const flying = [...meta.values()].filter((c) => c.up).sort((a, b) => b.z - a.z || a.x - b.x).slice(0, count)
        .map((c, i) => ({ el: els.get(c.id), x: c.x, y: c.y, vx: (i % 2 ? 1 : -1) * (2 + ((i * 7) % 5)), vy: -((i * 3) % 7), wait: i * 5 }));
      flying.forEach((f) => { f.el.style.transition = 'none'; });
      const began = state;
      await new Promise((resolve) => {
        let frames = 0;
        const tick = () => {
          if (state !== began || !root.isConnected || ++frames > 170) return resolve();
          flying.forEach((f) => {
            if (f.wait-- > 0 || f.x < -cw || f.x > width) return;
            f.vy += 0.9;
            f.x += f.vx;
            f.y += f.vy;
            if (f.y > height - ch) {
              f.y = height - ch;
              f.vy *= -0.78;
            }
            f.el.style.zIndex = 900;
            f.el.style.transform = `translate(${f.x}px, ${f.y}px)`;
          });
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        // В скрытой вкладке кадров нет — окно итога это держать не должно.
        setTimeout(resolve, 3200);
      });
    }
  };
}
