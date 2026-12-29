// Optional game server. Every call returns null when it is unreachable and the game carries on offline.
const base = import.meta.env?.VITE_API_URL ?? '';

function guestId() {
  let id = localStorage.getItem('guest');
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem('guest', id);
  }
  return id;
}

async function call(path, body) {
  try {
    const res = await fetch(`${base}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', 'x-vk-params': location.search.slice(1), 'x-guest': guestId() },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(5000)
    });
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export const hello = (name, ref) => call('hello', { name, ref });
export const clubs = () => call('clubs');
export const joinClub = (options) => call('clubs', options);
export const gift = (friends) => call('gifts', { friends });
export const ack = (ids) => call('ack', { ids });
export const save = (wallet) => call('save', { wallet });
export const newGame = (options) => call('games', options);
export const finishGame = (id, payload) => call(`games/${encodeURIComponent(id)}/finish`, payload);
export const recording = (id) => call(`recordings/${encodeURIComponent(id)}`);
export const opponent = (mode) => call(`opponent?mode=${encodeURIComponent(mode)}`);
export const fighter = (friends) => call(`fighter${friends?.length ? `?friends=${friends.map(Number).join(',')}` : ''}`);
export const fighterById = (id) => call(`fighters/${encodeURIComponent(id)}`);
export const top = (friends) => call(`top${friends?.length ? `?friends=${friends.map(Number).join(',')}` : ''}`);
export const track = (name) => call('track', { name });
export const remind = (on) => call('remind', { on });
export const support = (text) => call('support', { text });
