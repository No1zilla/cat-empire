/**
 * Миссии ВКонтакте. Игрок выполнил — сервер сообщает VK, тот постит в ленту друзей
 * и даёт баллы VK. Своих наград за миссии не раздаём.
 * Номера миссий из кабинета лежат на сервере (VK_MISSIONS), клиент знает только ключи.
 */
import { socialApi } from '../api/social.js';
import { getPlatform } from '../platform/index.js';

const STORAGE_KEY = 'cat_empire_missions_v1';

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return { done: raw?.done || [], sent: raw?.sent || [] };
  } catch (e) {
    return { done: [], sent: [] };
  }
}

function save(state) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
}

/** Что уже заслужено по прогрессу: так миссии получают и те, кто играл до их появления. */
export function earnedByProgress({ maxLevel = 1, merges = 0 } = {}) {
  const ids = [];
  if (merges >= 1 || maxLevel >= 2) ids.push('first_merge');
  if (merges >= 100) ids.push('merges100');
  [4, 7, 11, 15].forEach((level) => { if (maxLevel >= level) ids.push(`cat${level}`); });
  return ids;
}

let sending = false;
// Что сервер не принял (номер не заведён или нет связи), до перезагрузки не повторяем.
const tried = new Set();

async function flush() {
  if (sending || getPlatform().id !== 'vk') return;
  const { done, sent } = load();
  const ids = done.filter((id) => !sent.includes(id) && !tried.has(id));
  if (!ids.length) return;
  sending = true;
  ids.forEach((id) => tried.add(id));
  const res = await socialApi.missions(ids);
  sending = false;
  if (res?.done?.length) {
    const state = load();
    save({ done: state.done, sent: [...new Set([...state.sent, ...res.done])] });
  }
  flush();
}

export function completeMissions(...ids) {
  const state = load();
  const fresh = ids.filter((id) => !state.done.includes(id));
  if (fresh.length) save({ done: [...state.done, ...fresh], sent: state.sent });
  flush();
}

export const checkProgressMissions = (progress) => completeMissions(...earnedByProgress(progress));
