/** Отчёт одним файлом: снимки внутри, открывается без интернета. */
import fs from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const img = (b64, alt, type = 'webp') => (b64 ? `<img loading="lazy" alt="${esc(alt)}" src="data:image/${type};base64,${b64}">` : '<div class="none">нет снимка</div>');

export function writeReport(out, { results, maps, seconds, url, size }) {
  const failed = results.filter((r) => !r.ok).length;
  const buttons = maps.reduce((n, m) => n + m.elements.length, 0);
  const layout = maps.reduce((n, m) => n + m.elements.filter((e) => e.bad.length).length, 0);
  const missing = maps.reduce((n, m) => n + m.missing.length, 0);
  const scenes = [...new Map([...results.map((r) => [r.scene, r.sceneTitle]), ...maps.map((m) => [m.id, m.title])])];

  const card = (r) => `<article class="${r.ok ? 'ok' : 'bad'}"><h3>${r.ok ? '✔' : '✖'} ${esc(r.title)}</h3>
<div class="pair"><figure>${img(r.before, 'до')}<figcaption>До: куда нажал</figcaption></figure><figure>${img(r.after, 'после')}<figcaption>После: что стало</figcaption></figure></div>
<div class="text"><b>Ждали</b><ul>${r.checks.map((c) => `<li class="${c.ok ? 'ok' : 'bad'}">${c.ok ? '✔' : '✖'} ${esc(c.text)}</li>`).join('')}</ul>
<b>Что изменилось</b><ul>${r.diff.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></div>
${r.strip?.length ? `<div class="strip">${r.strip.map((f, i) => img(f, `кадр ${i + 1}`)).join('')}</div>` : ''}</article>`;
  const section = ([id, title]) => {
    const map = maps.find((m) => m.id === id);
    const list = results.filter((r) => r.scene === id);
    const bad = list.filter((r) => !r.ok).length + (map ? map.elements.filter((e) => e.bad.length).length + map.missing.length : 0);
    return `<section id="${id}" class="${bad ? 'bad' : 'ok'}"><h2>${esc(title)} <small>${list.length - list.filter((r) => !r.ok).length} из ${list.length}</small></h2>
${map ? `<div class="map">${img(map.image, 'карта кнопок')}<ol>${map.elements.map((e) => `<li class="${e.bad.length ? 'bad' : ''}">${esc(e.name)}${e.off ? ' <i>(неактивна)</i>' : ''}${e.bad.length ? ` — ${esc(e.bad.join('; '))}` : ''}</li>`).join('')}</ol>${map.missing.length ? `<p class="bad">Ожидались, но не нашлись: ${esc(map.missing.join(', '))}</p>` : ''}</div>` : ''}
<div class="cards">${list.map(card).join('')}</div></section>`;
  };

  const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Проверка интерфейса</title><style>
:root{color-scheme:light dark;--bg:light-dark(#f6f5f2,#17161a);--card:light-dark(#fff,#232127);--line:light-dark(#ddd8cf,#3a3740);--ok:light-dark(#12813f,#5ad08a);--bad:light-dark(#c01f1f,#ff7b7b)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);font:15px/1.45 system-ui,sans-serif}header{padding:24px 24px 12px}h1{margin:0 0 6px;font-size:26px}nav{display:flex;flex-wrap:wrap;gap:6px;padding:10px 24px;position:sticky;top:0;background:var(--bg);border-bottom:1px solid var(--line);z-index:2;max-height:32vh;overflow:auto}
nav a{padding:3px 9px;border:1px solid var(--line);border-radius:9px;text-decoration:none;color:inherit;font-size:13px}nav a.bad{color:var(--bad);border-color:var(--bad)}
section{padding:18px 24px;border-bottom:1px solid var(--line);scroll-margin-top:120px}h2 small{font-weight:400;opacity:.7}.map{display:flex;gap:20px;flex-wrap:wrap;margin-bottom:16px}.map img{width:260px;border-radius:12px}.map ol{columns:2;margin:0;font-size:13px;max-width:720px;padding-left:28px}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,430px),1fr));gap:14px}article{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;content-visibility:auto;contain-intrinsic-size:430px 620px}article.bad{border:2px solid var(--bad)}h3{margin:0 0 8px;font-size:16px}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}figure{margin:0}img{width:100%;display:block;border-radius:8px;cursor:zoom-in}figcaption{font-size:12px;opacity:.75;text-align:center;padding-top:3px}.text{font-size:13px;margin-top:8px}ul{margin:2px 0 8px;padding-left:18px}li.ok{color:var(--ok)}.bad>li,li.bad,p.bad{color:var(--bad)}.strip{display:grid;grid-template-columns:repeat(6,1fr);gap:4px}
body.fails section.ok,body.fails article.ok{display:none}dialog{border:0;padding:0;background:none;max-width:none}dialog img{height:94vh;width:auto}dialog::backdrop{background:#000c}</style>
<header><h1>${failed + layout + missing ? '✖ Есть провалы' : '✔ Всё работает'}</h1>
<p>Действий: ${results.length}, прошло ${results.length - failed}, провалено ${failed}. Кнопок на экранах: ${buttons}, с огрехами вёрстки ${layout}, не нашлось ${missing}. Экран ${size.width}×${size.height}, ${seconds} с, ${esc(url)}, ${new Date().toLocaleString('ru-RU')}.</p>
<p>Красный кружок и линия: палец. Зелёная рамка: где изменилась картинка (движение фона отсеяно). VK, сервер и оплата поддельные.</p>
<label><input type="checkbox" onchange="document.body.classList.toggle('fails',this.checked)"> только провалы</label></header>
<nav>${scenes.map(([id, title]) => { const m = maps.find((x) => x.id === id); return `<a href="#${id}" class="${results.some((r) => r.scene === id && !r.ok) || (m && (m.missing.length || m.elements.some((e) => e.bad.length))) ? 'bad' : ''}">${esc(title)}</a>`; }).join('')}</nav>
${scenes.map(section).join('')}
<dialog onclick="this.close()"><img alt=""></dialog><script>addEventListener('click',e=>{if(e.target.matches('article img,.map img')){const d=document.querySelector('dialog');d.firstChild.src=e.target.src;d.showModal()}})</script></html>`;
  const file = path.join(out, 'index.html');
  fs.writeFileSync(file, html);
  fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ results: results.map(({ before, after, strip, ...r }) => r), maps: maps.map(({ image, ...m }) => m) }, null, 1));
  return { file, failed: failed + layout + missing, buttons, layout, seconds };
}
