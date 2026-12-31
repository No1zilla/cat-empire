/**
 * Запросы игр вдвоём (дурак и гонка косынки). Отдельно от apiRequest: тот при неудаче повторяет запрос
 * без подписи, а ход и приз повторять нельзя. null — сервера не слышно.
 */
import { resolveApiBase, getVkSignHeader, getTelegramInitData } from './client.js';

async function tableRequest(game, path, body) {
  const headers = {};
  const initData = getTelegramInitData();
  if (initData) headers['x-telegram-init-data'] = initData;
  else headers['x-vk-sign'] = getVkSignHeader();
  if (body) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(`${resolveApiBase()}/${game}/${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body && JSON.stringify(body),
      credentials: 'omit',
      signal: controller.signal
    });
    const data = res.ok ? await res.json() : null;
    // Старый сервер без этих ручек отвечает чем угодно: считаем, что его нет.
    return data && typeof data.ok === 'boolean' ? data : null;
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const durakRequest = (path, body) => tableRequest('durak', path, body);
export const klondikeRequest = (path, body) => tableRequest('klondike', path, body);
