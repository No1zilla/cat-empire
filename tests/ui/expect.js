/** Словарь ожиданий: каждое умеет сказать, чего ждали, и проверить по снимкам состояния «до» и «после». */
const num = (n) => Number(n).toLocaleString('ru-RU');
const added = (b, a) => { const left = [...b.texts]; return a.texts.filter((t) => { const i = left.indexOf(t); if (i < 0) return true; left.splice(i, 1); return false; }); };
export const newTexts = added;
const count = (s) => s.cats.filter(Boolean).length;
const make = (text, test) => ({ text, test });
const has = (list, t) => list.some((x) => (t instanceof RegExp ? t.test(x) : x.includes(t)));
const show = (t) => (t instanceof RegExp ? t.source : t);

export const opens = (title) => make(`открылось окно «${title}»`, (b, a) => a.windows.filter((w) => w === title).length > b.windows.filter((w) => w === title).length);
export const closes = (title) => make(title ? `закрылось окно «${title}»` : 'окно закрылось', (b, a) => (title ? !a.windows.includes(title) && b.windows.includes(title) : a.windows.length < b.windows.length));
export const says = (text) => make(`появилась надпись «${show(text)}»`, (b, a) => has(added(b, a), text));
export const shows = (text) => make(`видно «${show(text)}»`, (b, a) => has(a.texts, text));
export const hides = (text) => make(`пропало «${show(text)}»`, (b, a) => has(b.texts, text) && !has(a.texts, text));
export const gems = (n) => make(`рубины ${n > 0 ? '+' : '−'}${Math.abs(n)}`, (b, a) => a.gems - b.gems === n);
export const gemsUp = make('рубинов стало больше', (b, a) => a.gems > b.gems);
export const coinsUp = (min = 1) => make(`монет стало больше минимум на ${num(min)}`, (b, a) => a.coins - b.coins >= min);
export const minutes = (m) => make(`монеты за ${m} мин дохода`, (b, a) => a.coins - b.coins >= b.income * m * 60 * 0.98);
export const coinsDown = make('монет стало меньше', (b, a) => a.coins < b.coins);
export const cats = (n) => make(n > 0 ? `котов на поле +${n}` : `котов на поле −${-n}`, (b, a) => count(a) - count(b) === n);
export const catsMore = make('котов на поле стало больше', (b, a) => count(a) > count(b));
export const catsLess = make('котов на поле стало меньше', (b, a) => count(a) < count(b));
export const sameCats = make('коты остались на своих местах', (b, a) => b.cats.join() === a.cats.join());
export const at = (slot, level) => make(level ? `в клетке ${slot + 1} кот ${level} ур.` : `клетка ${slot + 1} пустая`, (b, a) => a.cats[slot] === level);
export const best = (n) => make(`лучший кот стал ${n} ур.`, (b, a) => a.max === n);
export const income2 = make('доход вырос вдвое', (b, a) => a.income >= b.income * 1.95);
export const vk = (name, params = '') => make(`вызван VK: ${name}${params ? ` (${params})` : ''}`, (b, a) => a.calls.slice(b.calls.length).some((c) => c.startsWith(`${name} `) && c.includes(params)));
export const yard = (path) => make(`серверу ушёл запрос ${path}`, (b, a) => a.server.slice(b.server.length).includes(path));
export const stored = (key, test, text) => make(text, (b, a) => { try { return test(JSON.parse(a.saved[key]), JSON.parse(b.saved[key] || 'null')); } catch { return false; } });
export const picture = (share = 0.002) => make(`картинка изменилась хотя бы на ${share * 100}%`, (b, a, px) => px.share >= share);
export const samePicture = make('картинка такая же, как была', (b, a, px) => px.share < 0.002);
export const nothing = make('ничего не произошло: кнопка неактивна', (b, a) => a.gems === b.gems && a.coins === b.coins && a.windows.join() === b.windows.join() && a.cats.join() === b.cats.join() && a.calls.filter((c) => !/Storage|Tapt|Track/.test(c)).length === b.calls.filter((c) => !/Storage|Tapt|Track/.test(c)).length);

/** Разбор разницы человеческими словами. */
export function describe(b, a, px) {
  const out = [];
  const delta = (name, x, y) => { if (x !== y) out.push(`${name}: ${num(x)} → ${num(y)} (${y > x ? '+' : '−'}${num(Math.abs(y - x))})`); };
  delta('Рубины', b.gems, a.gems);
  delta('Монеты', b.coins, a.coins);
  delta('Доход в секунду', b.income, a.income);
  delta('Лучший кот', b.max, a.max);
  delta('Слияний всего', b.merges, a.merges);
  const moved = a.cats.map((l, i) => (l === b.cats[i] ? '' : `кл. ${i + 1}: ${b.cats[i] || 'пусто'} → ${l || 'пусто'}`)).filter(Boolean);
  if (moved.length) out.push(`Поле: ${moved.slice(0, 6).join(', ')}${moved.length > 6 ? ` и ещё ${moved.length - 6}` : ''}`);
  const opened = a.windows.filter((w) => !b.windows.includes(w));
  const closed = b.windows.filter((w) => !a.windows.includes(w));
  if (opened.length) out.push(`Открылось: ${opened.join(', ')}`);
  if (closed.length) out.push(`Закрылось: ${closed.join(', ')}`);
  const plus = [...new Set(added(b, a))].filter((t) => t.length > 1);
  const minus = [...new Set(added(a, b))].filter((t) => t.length > 1);
  const cut = (l) => l.slice(0, 5).map((t) => `«${t.replace(/\s+/g, ' ').slice(0, 60)}»`).join(', ') + (l.length > 5 ? ` и ещё ${l.length - 5}` : '');
  if (plus.length) out.push(`Появилось: ${cut(plus)}`);
  if (minus.length) out.push(`Исчезло: ${cut(minus)}`);
  const calls = a.calls.slice(b.calls.length).filter((c) => !/StorageSet|Taptic|TrackEvent|CheckBanner/.test(c));
  if (calls.length) out.push(`Вызовы VK: ${calls.slice(0, 4).join('; ')}`);
  const server = a.server.slice(b.server.length);
  if (server.length) out.push(`Запросы двора: ${server.join(', ')}`);
  if (px.box) out.push(`Картинка: изменилось ${(px.share * 100).toFixed(1).replace('.', ',')}% экрана`);
  else out.push('Картинка: без изменений');
  return out;
}
