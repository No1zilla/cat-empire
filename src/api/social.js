/**
 * Клиент социальной части. Всё идёт на наш сервер; если он недоступен,
 * функции возвращают null, а экран честно говорит «нет связи».
 */
import { resolveApiBase, getVkSignHeader, getTelegramInitData } from './client.js';

async function request(path, body) {
  const headers = {};
  const initData = getTelegramInitData();
  if (initData) headers['x-telegram-init-data'] = initData;
  else {
    const sign = getVkSignHeader();
    if (sign) headers['x-vk-sign'] = sign;
  }
  if (body) headers['Content-Type'] = 'application/json';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${resolveApiBase()}/social${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'omit',
      signal: controller.signal
    });
    return res.ok ? await res.json() : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const socialApi = {
  state: () => request('/state'),
  empire: (id) => request(`/empire?id=${encodeURIComponent(id)}`),
  score: (week, score) => request('/score', { week, score }),
  createPride: (first, second, emblem) => request('/pride/create', { first, second, emblem }),
  joinPride: (id) => request('/pride/join', { id }),
  leavePride: () => request('/pride/leave', {}),
  gift: (to) => request('/gift', { to }),
  claimGifts: () => request('/gifts/claim', {}),
  friendGift: (to) => request('/friends/gift', { to }),
  say: (phrase) => request('/chat', { phrase }),
  reminders: (enabled, extra = {}) => request('/reminders', { ...extra, enabled }),
  missions: (ids) => request('/missions', { ids }),
  claimReward: () => request('/reward/claim', {}),
  cupState: () => request('/klondike/state'),
  cupScore: (week, score) => request('/klondike/score', { week, score }),
  cupClaim: () => request('/klondike/claim', {})
};

export default socialApi;
