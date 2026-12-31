/**
 * Что соперник видит о игроке: имя без фамилии и лучший кот.
 * Имя присылает сам клиент при сохранении, поэтому пропускаем только буквы — иначе
 * это поле стало бы свободным чатом со ссылками и телефонами.
 */
export function cleanName(raw) {
  return String(raw || '').replace(/[^\p{L}\p{M} -]/gu, '').trim().slice(0, 14);
}

export async function durakProfile(pool, key) {
  let row = null;
  try {
    row = pool ? (await pool.query('SELECT first_name, max_cat_level FROM users WHERE vk_id = $1', [key])).rows[0] : null;
  } catch (e) {
    console.warn('durak profile:', e.message);
  }
  return {
    name: cleanName(row?.first_name) || 'Котовод',
    level: Math.min(15, Math.max(1, Math.round(Number(row?.max_cat_level)) || 1))
  };
}
