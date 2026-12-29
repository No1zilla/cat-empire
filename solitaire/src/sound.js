// Sounds are synthesised, so there is nothing to download.
let ctx = null;
let muted = localStorage.getItem('muted') === '1';

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('muted', muted ? '1' : '0');
  return muted;
}

function tone(freq, { at = 0, len = 0.15, type = 'sine', gain = 0.12, to = freq } = {}) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + len);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + len);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + len + 0.02);
}

/** A short filtered noise burst: the sound of card stock sliding. */
function swish({ at = 0, len = 0.07, freq = 2500, gain = 0.18 } = {}) {
  const t = ctx.currentTime + at;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  amp.gain.value = gain;
  source.connect(filter).connect(amp).connect(ctx.destination);
  source.start(t);
}

/** One dealt card meeting the table: a short click with the harsh top end rounded off. */
function click(at) {
  const t = ctx.currentTime + at;
  const len = 0.048;
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const rise = data.length * 0.284;
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.min(1, i / rise) * (1 - i / data.length) ** 2.4;
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.Q.value = 0.8;
  // No two cards sound quite alike, which keeps a deal from ringing like a machine.
  filter.frequency.value = 1510 + Math.random() * 500;
  amp.gain.value = 0.34;
  source.connect(filter).connect(amp).connect(ctx.destination);
  source.start(t);
}

const SOUNDS = {
  // Picking something in a menu: a soft rising tick. The rustle belongs to cards.
  tap: () => tone(520, { len: 0.07, gain: 0.07, to: 780 }),
  move: () => swish(),
  draw: () => swish({ freq: 3800, len: 0.05 }),
  // As long as the cards take to fly out.
  deal: () => {
    for (let i = 0; i < 10; i++) click(i * 0.058);
  },
  home: (step = 0) => {
    const f = 440 * 2 ** (Math.min(step, 24) / 12);
    swish({ gain: 0.1 });
    tone(f, { len: 0.28, type: 'triangle' });
    tone(f * 1.5, { at: 0.05, len: 0.3, gain: 0.07 });
  },
  no: () => tone(180, { len: 0.12, type: 'square', gain: 0.04, to: 130 }),
  coin: () => {
    tone(1046, { len: 0.1, type: 'square', gain: 0.05 });
    tone(1568, { at: 0.08, len: 0.25, type: 'square', gain: 0.05 });
  },
  freeze: () => {
    for (let i = 0; i < 8; i++) tone(2600 - i * 180, { at: i * 0.05, len: 0.25, gain: 0.04 });
  },
  win: () => [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, { at: i * 0.11, len: 0.35, type: 'triangle' })),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, { at: i * 0.18, len: 0.35, type: 'triangle' }))
};

export function play(name, arg) {
  if (muted) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    SOUNDS[name](arg);
  } catch {
    // Sound is decoration; a blocked audio context must never break a move.
  }
}
