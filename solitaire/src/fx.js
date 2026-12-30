// Particles on a full-screen canvas: sparks when a card goes home, confetti and coins on a win.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = document.createElement('canvas');
canvas.id = 'fx';
document.body.append(canvas);
const g = canvas.getContext('2d');
let parts = [];
let running = false;

/** Fits the bitmap to the canvas on screen. Checked every frame: while a phone is still loading the
    page, innerHeight can be twice the real one, and no resize event follows when it settles. */
function fit() {
  const k = devicePixelRatio || 1;
  const [w, h] = [Math.round(canvas.clientWidth * k), Math.round(canvas.clientHeight * k)];
  if (canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
  g.setTransform(k, 0, 0, k, 0, 0);
}

function wipe() {
  g.save();
  g.resetTransform();
  g.clearRect(0, 0, canvas.width, canvas.height);
  g.restore();
}

function loop() {
  fit();
  wipe();
  parts = parts.filter((p) => p.life > 0 && p.y < innerHeight + 30);
  for (const p of parts) {
    p.life -= 1;
    p.vy += p.gravity;
    p.vx *= 0.985;
    p.x += p.vx;
    p.y += p.vy;
    p.a += p.spin;
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.a);
    g.globalAlpha = Math.min(1, p.life / 20);
    g.fillStyle = p.color;
    if (p.shape === 'star') {
      g.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 ? p.size * 0.35 : p.size;
        g.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
      }
      g.fill();
    } else {
      g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 + Math.abs(Math.sin(p.a)) * p.size * 0.4);
    }
    g.restore();
  }
  running = parts.length > 0;
  if (running) requestAnimationFrame(loop);
  else wipe();
}

function emit(count, make) {
  if (calm.matches) return;
  for (let i = 0; i < count; i++) parts.push(make(i));
  if (!running) {
    running = true;
    requestAnimationFrame(loop);
  }
}

export const burst = (x, y, colors = ['#fff3c4', '#ffd45e', '#ffffff']) =>
  emit(18, (i) => {
    const a = (i / 18) * Math.PI * 2;
    const v = 1.5 + Math.random() * 3;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 1, gravity: 0.09, life: 30 + Math.random() * 25, size: 3 + Math.random() * 5, color: colors[i % colors.length], shape: 'star', a: 0, spin: 0.1 };
  });

export const confetti = () =>
  emit(170, (i) => ({
    x: innerWidth * Math.random(),
    y: -20 - Math.random() * innerHeight * 0.5,
    vx: Math.random() * 3 - 1.5,
    vy: 2 + Math.random() * 3,
    gravity: 0.04,
    life: 220,
    size: 7 + Math.random() * 7,
    color: ['#ffd45e', '#e8354a', '#39c98a', '#4aa8ff', '#fff3c4'][i % 5],
    shape: i % 6 ? 'paper' : 'star',
    a: Math.random() * 6,
    spin: Math.random() * 0.3 - 0.15
  }));

/** Drops whatever is still in the air, so one game's party never covers the next table. */
export function clear() {
  parts = [];
}

/** Floating "x3" style label. */
export function pop(x, y, text) {
  const el = document.createElement('div');
  el.className = 'pop';
  el.textContent = text;
  el.style.left = `${Math.max(40, Math.min(innerWidth - 40, x))}px`;
  el.style.top = `${y}px`;
  document.body.append(el);
  setTimeout(() => el.remove(), 900);
}

const gone = (tag, name, ms) => {
  const el = document.createElement(tag);
  el.className = name;
  document.body.append(el);
  setTimeout(() => el.remove(), ms);
  return el;
};

/** A blow flies from the card that dealt it to the face it hurts, then `land` runs. */
export function bolt(from, to, heavy, land) {
  if (calm.matches) return land();
  const orb = gone('i', heavy ? 'bolt heavy' : 'bolt', 380);
  const at = (p) => `${p.x}px ${p.y}px`;
  orb.animate(
    [
      { translate: at(from), scale: 0.6 },
      { translate: at({ x: (from.x + to.x) / 2, y: Math.min(from.y, to.y) - 60 }), scale: 1.4, offset: 0.5 },
      { translate: at(to), scale: 1 }
    ],
    { duration: 380, easing: 'cubic-bezier(.4, 0, .8, .6)', fill: 'forwards' }
  );
  // A timer, not the end of the animation: a hidden tab runs no animations.
  setTimeout(() => {
    burst(to.x, to.y);
    land();
  }, 380);
}

/** The finishing blow: a flash and shards from where the rival's face is. */
export function explode(x, y) {
  if (calm.matches) return;
  gone('i', 'boom', 600).style.translate = `${x}px ${y}px`;
  emit(110, (i) => {
    const a = Math.random() * Math.PI * 2;
    const v = 4 + Math.random() * 9;
    return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, gravity: 0.28, life: 45 + Math.random() * 35, size: 6 + Math.random() * 11, color: ['#ffd45e', '#ff5a36', '#ffffff', '#e8354a', '#fff3c4'][i % 5], shape: i % 3 ? 'paper' : 'star', a: Math.random() * 6, spin: Math.random() * 0.4 - 0.2 };
  });
}

/** Big words over the table; a new one replaces the last. */
export function banner(text, y) {
  document.querySelector('.combo')?.remove();
  const el = gone('div', 'combo', 1000);
  el.textContent = text;
  el.style.top = `${y}px`;
}
