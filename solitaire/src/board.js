// The table. Every card is one persistent element that glides to wherever the layout puts it,
// which is what gives deals, moves, flips and undo their animation.
import { cardBack, cardFace, suit, RANKS, SUIT_NAMES } from './art.js';

export class Board {
  constructor(root, onMove) {
    this.root = root;
    this.onMove = onMove;
    this.els = new Map();
    this.meta = new Map();
    this.press = null;
    root.addEventListener('pointerdown', (e) => this.down(e));
    // A finger also sends a click after it lifts. The move is already made by then, and that click
    // would land on whatever the move has just opened: it closed «Ходов больше нет» at once.
    root.addEventListener('touchend', (e) => e.cancelable && e.preventDefault());
    window.addEventListener('pointermove', (e) => this.drag(e));
    window.addEventListener('pointerup', (e) => this.release(e, false));
    window.addEventListener('pointercancel', (e) => this.release(e, true));
    new ResizeObserver(() => this.state && this.render(this.state, { instant: true })).observe(root);
  }

  /** Builds the cards for a new game and deals them from one spot. */
  start(game, state) {
    this.game = game;
    this.state = null;
    this.press = null;
    this.root.replaceChildren();
    this.els.clear();
    this.slotLayer = document.createElement('div');
    this.root.append(this.slotLayer);

    const back = cardBack();
    const { clientWidth: w, clientHeight: h } = this.root;
    // Deal from where the deck lies, so waiting cards never sit on top of the toolbar.
    const deck = w ? game.layout(state, w, h).cards.find((c) => c.from === 'd') : null;
    for (let id = 0; id < game.cards; id++) {
      const { rank, suit: s } = game.face(id);
      const el = document.createElement('div');
      el.className = 'card';
      el.dataset.id = id;
      el.innerHTML = `<div class="flip"><div class="front" aria-label="${RANKS[rank]} ${SUIT_NAMES[s]}">${cardFace(rank, s)}</div><div class="back">${back}</div></div><em></em>`;
      el.style.transition = 'none';
      el.style.transform = `translate(${deck?.x ?? 0}px, ${deck?.y ?? 0}px)`;
      el.firstChild.addEventListener('animationend', (e) => e.target.classList.remove('turn', 'shake'));
      this.els.set(id, el);
      this.root.append(el);
    }
    this.root.offsetWidth; // commit the start position before animating
    this.render(state, { deal: true });
  }

  render(state, { deal = false, instant = false } = {}) {
    const moved = this.state && this.state !== state;
    // The table changed under a held card (undo with another finger): let go of it.
    if (moved && this.press) this.drop();
    this.state = state;
    if (moved) this.unhint();
    const { clientWidth: w, clientHeight: h } = this.root;
    if (!w) return;
    const layout = (this.layout = this.game.layout(state, w, h));
    this.root.style.setProperty('--cw', `${layout.cw}px`);
    this.root.style.setProperty('--ch', `${layout.ch}px`);
    this.renderSlots(layout);

    this.meta.clear();
    const order = [...layout.cards].sort((a, b) => a.y - b.y || a.x - b.x);
    for (const c of order) this.meta.set(c.id, c);

    // Only the top two cards of a pile cast a shadow: twenty on one spot add up to a black frame.
    const piles = new Map();
    for (const c of layout.cards) piles.set(`${c.x},${c.y}`, [...(piles.get(`${c.x},${c.y}`) ?? []), c.z].sort((a, b) => b - a).slice(0, 2));

    let i = 0;
    for (const c of order) {
      const el = this.els.get(c.id);
      const to = `translate(${c.x}px, ${c.y}px)`;
      // Compare with what was asked for last time, not with el.style.transform: the browser
      // rounds fractions there, so a resting card looked moved and jumped over its neighbours.
      const changed = el.at !== to;
      el.at = to;
      const delay = deal && c.from !== 'd' ? i++ * 18 : 0;
      el.style.transition = instant ? 'none' : '';
      el.style.transitionDelay = `${delay}ms`;
      el.hidden = false;
      clearTimeout(el.reveal);
      if (deal && c.up) {
        // Travel face down, turn over on arrival.
        el.reveal = setTimeout(() => this.face(el, true, true), delay + 220);
      } else {
        this.face(el, c.up, !instant);
      }
      el.classList.toggle('playable', Boolean(c.from));
      el.classList.toggle('buried', c.z < piles.get(`${c.x},${c.y}`).at(-1));
      el.querySelector('em').textContent = c.count || '';
      // A travelling card must fly over everything, then settle into its pile.
      if (changed && (moved || deal) && !instant) {
        el.style.zIndex = 500 + c.z;
        clearTimeout(el.settle);
        el.settle = setTimeout(() => (el.style.zIndex = c.z), 260 + delay);
      } else {
        clearTimeout(el.settle);
        el.style.zIndex = c.z;
      }
      el.style.transform = to;
    }
    for (const [id, el] of this.els) if (!this.meta.has(id)) el.hidden = true;
  }

  face(el, up, animate) {
    if (el.classList.contains('up') === up) return;
    el.classList.toggle('up', up);
    const inner = el.firstChild;
    inner.classList.remove('turn', 'shake');
    if (!animate) return;
    inner.offsetWidth; // restart the animation
    inner.classList.add('turn');
  }

  drop() {
    this.press?.cards?.forEach(({ el }) => {
      el.classList.remove('lifted');
      el.style.transition = '';
    });
    this.press = null;
  }

  renderSlots({ slots }) {
    this.slotLayer.replaceChildren(
      ...slots.map((slot) => {
        const el = document.createElement('div');
        el.className = `slot ${slot.kind}`;
        el.at = `translate(${slot.x}px, ${slot.y}px)`;
        el.style.transform = el.at;
        if (slot.from) el.dataset.from = slot.from;
        if (slot.kind === 'suit') el.innerHTML = `<b>A</b><svg viewBox="0 0 100 100">${suit(slot.label)}</svg>`;
        if (slot.kind === 'king') el.textContent = 'K';
        if (slot.kind === 'recycle') el.textContent = '↻';
        return el;
      })
    );
  }

  down(e) {
    if (this.press || !this.state || e.button > 0) return;
    const card = e.target.closest('.card');
    const meta = card
      ? this.meta.get(Number(card.dataset.id))
      : { from: e.target.closest('.slot')?.dataset.from };
    if (!meta?.from) return;
    this.press = { meta, id: e.pointerId, x: e.clientX, y: e.clientY, cards: null };
  }

  drag(e) {
    const p = this.press;
    if (!p || p.id !== e.pointerId || p.meta.from === 'd') return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.cards) {
      if (Math.hypot(dx, dy) < 8) return;
      p.cards = this.game.picked(this.state, p.meta.from, p.meta.n).map((id) => ({ el: this.els.get(id), at: this.meta.get(id) }));
      p.cards.forEach(({ el }, k) => {
        clearTimeout(el.settle);
        el.style.transition = 'none';
        el.style.zIndex = 900 + k;
        el.classList.add('lifted');
      });
    }
    for (const { el, at } of p.cards) el.style.transform = `translate(${at.x + dx}px, ${at.y + dy}px)`;
    p.dx = dx;
    p.dy = dy;
  }

  release(e, cancelled) {
    const p = this.press;
    if (!p || p.id !== e.pointerId) return;
    this.drop();
    const { from, n = 1 } = p.meta;
    let move = null;
    if (!cancelled) {
      if (p.cards?.length) move = this.dropTarget(p);
      else if (!p.cards) move = from === 'd' ? { from } : this.game.best(this.state, from, n);
    }
    const ok = move && this.onMove(move);
    if (!ok) {
      this.render(this.state);
      if (!cancelled && !p.cards) this.shake(from, n);
    }
  }

  /** The zone that overlaps the dragged card the most. */
  dropTarget({ meta, cards, dx = 0, dy = 0 }) {
    const { cw, ch, zones } = this.layout;
    const left = cards[0].at.x + dx;
    const top = cards[0].at.y + dy;
    let to = null;
    let area = cw * ch * 0.15;
    for (const z of zones) {
      const w = Math.min(left + cw, z.x + z.w) - Math.max(left, z.x);
      const h = Math.min(top + ch, z.y + z.h) - Math.max(top, z.y);
      if (w > 0 && h > 0 && w * h > area) [to, area] = [z.to, w * h];
    }
    return to ? { from: meta.from, to, n: meta.n } : null;
  }

  idsOf(from, n = 1) {
    return [...this.meta.values()].filter((c) => c.from === from && (c.n ?? 1) === n).map((c) => c.id);
  }

  shake(from, n) {
    for (const id of this.idsOf(from, n).slice(-1)) {
      const el = this.els.get(id).firstChild;
      el.classList.remove('shake');
      el.offsetWidth;
      el.classList.remove('turn');
      el.classList.add('shake');
    }
  }

  unhint() {
    for (const el of this.root.querySelectorAll('.hinted')) el.classList.remove('hinted');
  }

  /** @param {boolean} [keep] leave the glow on until the next move */
  hint(move, keep = false) {
    this.unhint();
    const glow = (el) => {
      el.classList.add('hinted');
      if (!keep) setTimeout(() => el.classList.remove('hinted'), 1300);
    };
    const source = this.idsOf(move.from, move.n || 1).at(-1);
    if (source !== undefined) glow(this.els.get(source));
    else for (const el of this.slotLayer.querySelectorAll('[data-from="d"]')) glow(el);
    // The four suit piles share one name; the card's suit picks the right one.
    const zones = this.layout.zones.filter((z) => z.to === move.to);
    const zone = move.to === 'f' ? zones[this.game.face(source).suit] : zones[0];
    if (!zone) return;
    const last = this.layout.cards.filter((c) => Math.abs(c.x - zone.x) < 1 && c.y >= zone.y - 4 && c.y < zone.y + zone.h).sort((a, b) => a.z - b.z).at(-1);
    const slot = [...this.slotLayer.children].find((el) => el.at === `translate(${zone.x}px, ${zone.y}px)`);
    const target = last ? this.els.get(last.id) : slot;
    if (target) glow(target);
  }

  /** The classic solitaire ending: cards leap off their piles and bounce away, top card first. */
  async cascade(count = 24) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !this.layout) return;
    const { clientWidth: width, clientHeight: height } = this.root;
    const { ch, cw } = this.layout;
    const cards = [...this.meta.values()].filter((c) => c.up).sort((a, b) => b.z - a.z || a.x - b.x).slice(0, count);
    const flying = cards.map((c, i) => ({
      el: this.els.get(c.id),
      x: c.x,
      y: c.y,
      vx: (i % 2 ? 1 : -1) * (2 + ((i * 7) % 5)),
      vy: -((i * 3) % 7),
      wait: i * 5
    }));
    for (const f of flying) f.el.style.transition = 'none';
    const state = this.state;
    await new Promise((resolve) => {
      let frames = 0;
      const step = () => {
        // A new game replaces the cards; stop rather than animate the old ones.
        if (this.state !== state || ++frames > 170) return resolve();
        for (const f of flying) {
          if (f.wait-- > 0 || f.x < -cw || f.x > width) continue;
          f.vy += 0.9;
          f.x += f.vx;
          f.y += f.vy;
          if (f.y > height - ch) {
            f.y = height - ch;
            f.vy *= -0.78;
          }
          f.el.style.zIndex = 900;
          f.el.style.transform = `translate(${f.x}px, ${f.y}px)`;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
      // A hidden tab gets no animation frames; never let that hold back the result screen.
      setTimeout(resolve, 3200);
    });
  }

  /** Viewport centre of a card, for particle effects. */
  centre(id) {
    const c = this.meta.get(id);
    const box = this.root.getBoundingClientRect();
    return c ? { x: box.left + c.x + this.layout.cw / 2, y: box.top + c.y + this.layout.ch / 2 } : { x: box.left + box.width / 2, y: box.top };
  }
}
