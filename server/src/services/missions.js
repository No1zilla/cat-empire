/**
 * Миссии ВКонтакте: secure.addAppEvent с сервисным ключом.
 * VK_MISSIONS связывает ключи игры с номерами из кабинета: "first_merge:3,cat4:4".
 */
const ALREADY_UNLOCKED = 1251;

export function missionIds(raw = '') {
  const ids = {};
  String(raw).split(',').forEach((pair) => {
    const [key, id] = pair.split(':').map((part) => part.trim());
    // 1 и 2 у VK заняты уровнем и очками.
    if (key && Number.isInteger(Number(id)) && Number(id) > 2) ids[key] = Number(id);
  });
  return ids;
}

export async function reportMissions(userKey, wanted, { serviceKey, ids, fetchImpl = fetch }) {
  const done = [];
  // Ключи Telegram содержат двоеточие: VK про них не знает.
  if (!serviceKey || String(userKey).includes(':') || !Array.isArray(wanted)) return { ok: true, done };
  for (const key of [...new Set(wanted.map(String))].slice(0, 20)) {
    if (!Object.hasOwn(ids, key)) continue;
    const res = await fetchImpl('https://api.vk.com/method/secure.addAppEvent', {
      method: 'POST',
      body: new URLSearchParams({ user_id: userKey, activity_id: ids[key], access_token: serviceKey, v: '5.199' })
    });
    const body = await res.json();
    if (!body.error || body.error.error_code === ALREADY_UNLOCKED) done.push(key);
    else console.warn('[missions] VK', body.error.error_code, body.error.error_msg);
  }
  return { ok: true, done };
}
