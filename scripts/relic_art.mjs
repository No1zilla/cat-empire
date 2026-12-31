/**
 * Рисунки «Царских реликвий»: векторные описания → public/assets/v2/relic_*.webp.
 *
 *   node scripts/relic_art.mjs            пересобрать картинки
 *
 * Всё нарисовано здесь, чужого арта нет. Порядок имён — тот же, что в src/config/treasury.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/assets/v2');
const SIZE = 192;
const INK = '#5a2a08';

const stops = (list) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('');
const linear = (id, list, x2 = 0, y2 = 1, x1 = 0, y1 = 0) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const radial = (id, list, cx = 0.35, cy = 0.3, r = 0.8) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;

const DEFS = [
  linear('gold', [[0, '#fff6b0'], [0.35, '#ffd23f'], [0.62, '#e8960f'], [0.8, '#ffcf4a'], [1, '#a85a06']]),
  linear('goldSide', [[0, '#b96a08'], [0.22, '#ffd646'], [0.42, '#fff8c4'], [0.62, '#f5ab1c'], [1, '#8f4a04']], 1, 0),
  linear('goldDeep', [[0, '#d98a10'], [1, '#7a3d04']]),
  radial('ruby', [[0, '#ffc0cf'], [0.3, '#ff3f66'], [0.75, '#c3103c'], [1, '#6d0520']]),
  radial('sapphire', [[0, '#d5efff'], [0.3, '#4fb4ff'], [0.75, '#1766d6'], [1, '#0a2c78']]),
  radial('emerald', [[0, '#d8ffe6'], [0.3, '#47e08a'], [0.75, '#0f9b58'], [1, '#04502c']]),
  radial('amethyst', [[0, '#f1dcff'], [0.3, '#b879ff'], [0.75, '#6f2fd0'], [1, '#32106e']]),
  radial('yarn', [[0, '#ffb3c4'], [0.35, '#f2486c'], [0.8, '#b8163f'], [1, '#74082a']]),
  linear('velvet', [[0, '#c4305a'], [1, '#6c0c2c']]),
  linear('ribbon', [[0, '#ff6b7f'], [1, '#b5122f']]),
  linear('paper', [[0, '#fffbe8'], [0.55, '#ffe9b4'], [1, '#e0b56b']]),
  linear('wood', [[0, '#c9793a'], [1, '#6b3210']]),
  radial('glass', [[0, '#ffffff', 0.95], [0.25, '#cfeaff', 0.75], [0.75, '#86b9f0', 0.55], [1, '#4a7ccc', 0.85]]),
  radial('orbGlass', [[0, '#f8ecff'], [0.25, '#b993ff'], [0.65, '#5a35c8'], [1, '#1e0f62']], 0.38, 0.32, 0.75),
  linear('sand', [[0, '#ffe58a'], [1, '#e8970e']]),
  linear('fish', [[0, '#fff3a0'], [0.45, '#ffbf2a'], [1, '#c46a05']])
].join('');

const S = `stroke="${INK}" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"`;
const thin = `stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;

/** Четырёхлучевой блик. */
const spark = (x, y, r, a = 1) => `<path d="M${x} ${y - r}Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y}Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r}Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y}Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z" fill="#fff" opacity="${a}"/>`;
const shine = (x, y, rx, ry, turn = -30, a = 0.75) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" opacity="${a}" transform="rotate(${turn} ${x} ${y})"/>`;
/** Камень в золотой оправе. */
const gem = (x, y, r, fill = 'ruby') => `<circle cx="${x}" cy="${y}" r="${r * 1.32}" fill="url(#gold)" ${thin}/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${fill})" stroke="${INK}" stroke-width="2"/>${shine(x - r * 0.32, y - r * 0.38, r * 0.34, r * 0.2)}`;
const paw = (x, y, k, fill) => `<g transform="translate(${x} ${y}) scale(${k})" fill="${fill}"><ellipse cx="0" cy="7" rx="11" ry="9"/><ellipse cx="-14" cy="-4" rx="5" ry="6.5"/><ellipse cx="-5" cy="-11" rx="5" ry="6.5"/><ellipse cx="6" cy="-11" rx="5" ry="6.5"/><ellipse cx="14" cy="-3" rx="5" ry="6.5"/></g>`;

const ART = {
  // --- Дворцовые забавы ---
  bowl: `
    <ellipse cx="128" cy="204" rx="66" ry="14" fill="url(#goldDeep)" ${S}/>
    <path d="M30 112C34 172 76 200 128 200s94-28 98-88Z" fill="url(#goldSide)" ${S}/>
    <ellipse cx="128" cy="112" rx="98" ry="34" fill="url(#gold)" ${S}/>
    <ellipse cx="128" cy="114" rx="78" ry="23" fill="url(#goldDeep)" ${thin}/>
    <ellipse cx="128" cy="120" rx="64" ry="14" fill="#fff3cf"/>
    <path d="M70 112q16-22 36-8q8-22 30-10q22-16 34 6q14-6 18 12q-20 12-60 12t-58-12Z" fill="#c9772e" ${thin}/>
    ${paw(128, 163, 1.25, '#8a4a06')}
    ${gem(68, 150, 11, 'sapphire')}${gem(188, 150, 11, 'sapphire')}
    ${shine(62, 172, 7, 18, -40, 0.65)}${spark(206, 88, 18)}${spark(48, 78, 11)}`,
  yarn: `
    <path d="M178 182c26 14 52 4 48-18c-4-18-28-14-24 2" fill="none" stroke="#b8163f" stroke-width="10" stroke-linecap="round"/>
    <circle cx="122" cy="128" r="84" fill="url(#yarn)" ${S}/>
    <g fill="none" stroke="#ffc2ce" stroke-width="5" stroke-linecap="round" opacity="0.8">
      <path d="M52 90C96 96 150 134 178 196"/><path d="M68 66C118 76 176 112 202 160"/><path d="M42 122C78 128 122 164 138 208"/><path d="M98 48C138 56 188 88 204 120"/>
    </g>
    <g fill="none" stroke="url(#gold)" stroke-width="8" stroke-linecap="round">
      <path d="M56 182C92 128 142 84 202 92"/><path d="M84 204C106 164 154 128 206 130"/><path d="M42 150C58 104 108 60 160 52"/>
    </g>
    ${shine(84, 84, 24, 14, -40, 0.6)}${spark(196, 56, 18)}${spark(40, 62, 11)}`,
  bell: `
    <circle cx="128" cy="200" r="22" fill="url(#goldSide)" ${S}/>
    <path d="M128 52c-50 0-60 46-64 84c-3 32-20 38-28 50c-4 8 0 14 10 14h164c10 0 14-6 10-14c-8-12-25-18-28-50c-4-38-14-84-64-84Z" fill="url(#goldSide)" ${S}/>
    <path d="M54 172q74 20 148 0" fill="none" stroke="${INK}" stroke-width="4"/>
    <path d="M57 184q71 18 142 0" fill="none" stroke="#fff3a8" stroke-width="5" stroke-linecap="round"/>
    <path d="M128 54C104 18 62 18 66 44c3 20 38 20 62 14C152 64 187 64 190 44c4-26-38-26-62 10Z" fill="url(#ribbon)" ${S}/>
    <path d="M118 56L88 98l18-4l10 14l18-46ZM138 56l30 42l-18-4l-10 14l-18-46Z" fill="url(#ribbon)" ${thin}/>
    <circle cx="128" cy="55" r="16" fill="url(#ribbon)" ${thin}/>
    ${gem(128, 140, 16, 'emerald')}
    ${shine(94, 110, 9, 30, 16, 0.6)}${spark(206, 96, 18)}${spark(46, 118, 12)}`,
  goldfish: `
    <path d="M166 128l62-58c12 22 6 44-10 58c16 14 22 36 10 58Z" fill="url(#fish)" ${S}/>
    <path d="M98 76c14-34 52-40 74-20l-18 34ZM106 178c6 28 34 40 56 28l-18-32Z" fill="url(#fish)" ${S}/>
    <path d="M24 128c18-42 56-62 92-60c34 2 60 30 72 60c-12 30-38 58-72 60c-36 2-74-18-92-60Z" fill="url(#fish)" ${S}/>
    <g fill="none" stroke="#a85a06" stroke-width="4" stroke-linecap="round">
      <path d="M104 96q18 14 0 30M128 90q18 14 0 30M128 124q18 14 0 30M104 130q18 14 0 30M152 108q16 12 0 26M152 138q14 10 0 22"/>
    </g>
    <circle cx="62" cy="114" r="15" fill="#fff" ${thin}/><circle cx="59" cy="116" r="8" fill="#2a1406"/><circle cx="56" cy="112" r="3" fill="#fff"/>
    <path d="M28 138q14 10 28 2" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
    ${gem(108, 70, 10, 'ruby')}${gem(84, 150, 12, 'sapphire')}
    ${shine(78, 92, 22, 8, -24, 0.7)}${spark(200, 46, 20)}${spark(48, 60, 13)}${spark(196, 214, 11)}`,

  // --- Мудрость звездочёта ---
  scroll: `
    <path d="M62 52h132v150H62Z" fill="url(#paper)" ${S}/>
    <rect x="44" y="30" width="168" height="36" rx="18" fill="url(#paper)" ${S}/>
    <rect x="44" y="190" width="168" height="36" rx="18" fill="url(#paper)" ${S}/>
    <circle cx="44" cy="48" r="12" fill="url(#gold)" ${thin}/><circle cx="212" cy="48" r="12" fill="url(#gold)" ${thin}/>
    <circle cx="44" cy="208" r="12" fill="url(#gold)" ${thin}/><circle cx="212" cy="208" r="12" fill="url(#gold)" ${thin}/>
    <g stroke="#9a6a34" stroke-width="6" stroke-linecap="round"><path d="M84 90h88M84 110h76M84 130h88M84 150h44"/></g>
    <path d="M150 162l-10 48l16-10l10 14l8-46ZM176 160l18 44l-18-4l-6 14l-12-48Z" fill="url(#ribbon)" ${thin}/>
    <circle cx="164" cy="160" r="27" fill="url(#velvet)" ${S}/>${paw(164, 161, 0.82, '#ffb9c6')}
    ${shine(92, 44, 30, 5, 0, 0.8)}${spark(214, 100, 16)}${spark(40, 128, 11)}`,
  hourglass: `
    <rect x="50" y="24" width="156" height="30" rx="12" fill="url(#gold)" ${S}/>
    <rect x="50" y="202" width="156" height="30" rx="12" fill="url(#gold)" ${S}/>
    <path d="M76 54c0 46 38 56 38 74s-38 28-38 74h104c0-46-38-56-38-74s38-28 38-74Z" fill="url(#glass)" ${S}/>
    <path d="M90 90c8 16 30 24 34 34h8c4-10 26-18 34-34Z" fill="url(#sand)"/>
    <path d="M128 122v54" stroke="#ffc12e" stroke-width="5" stroke-linecap="round" stroke-dasharray="2 9"/>
    <path d="M84 200c4-22 26-32 44-34c18 2 40 12 44 34Z" fill="url(#sand)"/>
    <rect x="56" y="52" width="14" height="152" rx="7" fill="url(#goldSide)" ${thin}/>
    <rect x="186" y="52" width="14" height="152" rx="7" fill="url(#goldSide)" ${thin}/>
    ${gem(128, 39, 9, 'ruby')}${gem(128, 217, 9, 'sapphire')}
    ${shine(94, 78, 6, 22, -18, 0.85)}${shine(94, 176, 6, 18, 20, 0.7)}${spark(220, 72, 17)}${spark(36, 162, 12)}`,
  amulet: `
    <path d="M40 24C52 76 86 92 118 96M216 24C204 76 170 92 138 96" fill="none" stroke="url(#gold)" stroke-width="10" stroke-linecap="round" stroke-dasharray="3 13"/>
    <circle cx="128" cy="98" r="17" fill="none" stroke="${INK}" stroke-width="15"/><circle cx="128" cy="98" r="17" fill="none" stroke="url(#gold)" stroke-width="8"/>
    <circle cx="128" cy="164" r="68" fill="url(#gold)" ${S}/>
    <circle cx="128" cy="164" r="50" fill="url(#sapphire)" ${thin}/>
    <path d="M150 132a40 40 0 1 0 14 56a32 32 0 0 1-14-56Z" fill="#fff6bd" ${thin}/>
    ${spark(146, 160, 13)}${spark(112, 140, 7)}${spark(108, 188, 5)}
    <g fill="#fff3a8" stroke="${INK}" stroke-width="2"><circle cx="128" cy="105" r="0"/><circle cx="69" cy="164" r="6"/><circle cx="187" cy="164" r="6"/><circle cx="128" cy="223" r="6"/></g>
    ${shine(94, 130, 16, 8, -42, 0.65)}${spark(214, 128, 17)}${spark(40, 204, 12)}`,
  crystal: `
    <path d="M66 202q62-28 124 0l14 28q-76 18-152 0Z" fill="url(#gold)" ${S}/>
    <circle cx="128" cy="112" r="88" fill="url(#orbGlass)" ${S}/>
    <path d="M128 172c-24 0-36-12-36-30c0-12 6-20 8-30l-2-30l22 16q8-2 16 0l22-16l-2 30c2 10 8 18 8 30c0 18-12 30-36 30Z" fill="#fff" opacity="0.28"/>
    <circle cx="114" cy="128" r="5" fill="#fff6bd"/><circle cx="142" cy="128" r="5" fill="#fff6bd"/>
    <path d="M60 188q68 34 136 0l-6 24q-62 22-124 0Z" fill="url(#goldSide)" ${S}/>
    ${gem(128, 212, 11, 'ruby')}
    ${shine(90, 66, 28, 15, -40, 0.75)}${shine(172, 162, 8, 18, 38, 0.35)}${spark(182, 66, 16)}${spark(76, 150, 9)}${spark(160, 96, 6)}${spark(222, 30, 14)}`,

  // --- Царские регалии ---
  ring: `
    <ellipse cx="128" cy="164" rx="76" ry="64" fill="none" stroke="${INK}" stroke-width="36"/>
    <ellipse cx="128" cy="164" rx="76" ry="64" fill="none" stroke="url(#goldSide)" stroke-width="26"/>
    <path d="M70 130q14-24 44-32" fill="none" stroke="#fff8c4" stroke-width="6" stroke-linecap="round"/>
    <path d="M74 72l22-40h64l22 40l-24 42h-60Z" fill="url(#gold)" ${S}/>
    <path d="M90 72l14-26h48l14 26l-16 28h-44Z" fill="url(#ruby)" ${thin}/>
    <path d="M104 46l12 16h24l12-16M90 72l26-10M166 72l-26-10M106 100l10-38M150 100l-10-38" fill="none" stroke="#ff9bb0" stroke-width="2.5" opacity="0.8"/>
    ${paw(128, 76, 0.8, '#ffd7df')}
    ${shine(112, 56, 11, 5, -28, 0.9)}${spark(194, 46, 20)}${spark(52, 92, 12)}${spark(214, 176, 11)}`,
  orb: `
    <circle cx="128" cy="140" r="86" fill="url(#gold)" ${S}/>
    <path d="M43 134q85 36 170 0l1 26q-86 36-172 0Z" fill="url(#goldDeep)" ${thin}/>
    <path d="M128 55q-42 50-24 110M128 55q42 50 24 110" fill="none" stroke="#a85a06" stroke-width="7"/>
    <rect x="112" y="40" width="32" height="20" rx="8" fill="url(#goldSide)" ${thin}/>
    <path d="M128 4l9 17l19 3l-14 13l4 19l-18-10l-18 10l4-19l-14-13l19-3Z" fill="url(#gold)" ${thin}/>
    ${gem(128, 164, 14, 'ruby')}${gem(76, 156, 10, 'sapphire')}${gem(180, 156, 10, 'emerald')}
    ${shine(90, 98, 27, 15, -40, 0.7)}${spark(208, 78, 18)}${spark(40, 74, 12)}`,
  sceptre: `
    <g transform="translate(128 130) scale(0.88) rotate(38) translate(-128 -128)">
      <rect x="115" y="88" width="26" height="146" rx="11" fill="url(#goldSide)" ${S}/>
      <path d="M115 122h26M115 134h26M115 194h26" stroke="${INK}" stroke-width="4"/>
      <rect x="117" y="140" width="22" height="50" fill="url(#velvet)" ${thin}/>
      <circle cx="128" cy="236" r="17" fill="url(#gold)" ${S}/>
      <path d="M106 66C70 66 44 40 42 14c18 8 24 8 32 4c0 14 6 18 16 18c0 10 6 14 22 14ZM150 66c36 0 62-26 64-52c-18 8-24 8-32 4c0 14-6 18-16 18c0 10-6 14-22 14Z" fill="url(#gold)" ${S}/>
      <path d="M100 88h56l-8 18h-40Z" fill="url(#gold)" ${S}/>
      <circle cx="128" cy="56" r="40" fill="url(#gold)" ${S}/>
      <circle cx="128" cy="56" r="27" fill="url(#amethyst)" ${thin}/>
      ${shine(117, 44, 11, 7, -38, 0.85)}
    </g>
    ${spark(214, 108, 17)}${spark(72, 66, 13)}${spark(46, 150, 10)}`,
  catcrown: `
    <path d="M40 188L26 62c24 4 46 22 56 44l26-30c6-14 12-24 20-34c8 10 14 20 20 34l26 30c10-22 32-40 56-44l-14 126Z" fill="url(#gold)" ${S}/>
    <path d="M42 90c14 8 24 18 30 30l-24 18ZM214 90c-14 8-24 18-30 30l24 18Z" fill="url(#velvet)" ${thin}/>
    <rect x="34" y="176" width="188" height="38" rx="14" fill="url(#goldSide)" ${S}/>
    <g fill="#fff6bd" ${thin}><circle cx="26" cy="58" r="11"/><circle cx="230" cy="58" r="11"/><circle cx="128" cy="38" r="12"/></g>
    ${gem(128, 128, 21, 'ruby')}${gem(80, 148, 11, 'sapphire')}${gem(176, 148, 11, 'sapphire')}
    ${gem(66, 195, 9, 'emerald')}${gem(128, 195, 11, 'ruby')}${gem(190, 195, 9, 'emerald')}
    ${shine(58, 116, 6, 24, -12, 0.65)}${spark(196, 112, 16)}${spark(128, 82, 9)}${spark(34, 24, 14)}${spark(222, 232, 12)}`,

  // Значок кнопки «Клад»: раскрытый ларец с камнями.
  casket: `
    <path d="M40 118c0-52 30-86 88-86s88 34 88 86Z" fill="url(#velvet)" ${S}/>
    <path d="M58 116c0-40 24-66 70-66s70 26 70 66Z" fill="#4a0820"/>
    <g ${thin}>
      <circle cx="78" cy="118" r="22" fill="url(#gold)"/><circle cx="178" cy="118" r="22" fill="url(#gold)"/><circle cx="128" cy="106" r="30" fill="url(#gold)"/>
    </g>
    ${gem(128, 92, 17, 'ruby')}${gem(90, 108, 12, 'sapphire')}${gem(168, 108, 12, 'emerald')}
    <path d="M34 118h188l-10 92q-84 20-168 0Z" fill="url(#velvet)" ${S}/>
    <rect x="28" y="112" width="200" height="30" rx="12" fill="url(#goldSide)" ${S}/>
    <path d="M62 142l5 72M194 142l-5 72" stroke="url(#gold)" stroke-width="16"/>
    <path d="M44 204q84 22 168 0" fill="none" stroke="url(#gold)" stroke-width="14" stroke-linecap="round"/>
    <rect x="103" y="128" width="50" height="50" rx="14" fill="url(#gold)" ${S}/>${paw(128, 154, 0.95, '#8a4a06')}
    ${spark(204, 58, 20)}${spark(54, 62, 12)}${spark(132, 50, 10)}`
};

const NAMES = {
  relic_bowl: 'bowl', relic_yarn: 'yarn', relic_bell: 'bell', relic_goldfish: 'goldfish',
  relic_scroll: 'scroll', relic_hourglass: 'hourglass', relic_amulet: 'amulet', relic_crystal: 'crystal',
  relic_ring: 'ring', relic_orb: 'orb', relic_sceptre: 'sceptre', relic_catcrown: 'catcrown',
  icon_relics: 'casket'
};

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 256 256"><defs>${DEFS}</defs>${body}</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, key] of Object.entries(NAMES)) {
  const data = await page.evaluate(async ({ markup, size }) => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d').drawImage(img, 0, 0, size, size);
    return canvas.toDataURL('image/webp', 0.92).split(',')[1];
  }, { markup: svg(ART[key]), size: SIZE });
  fs.writeFileSync(path.join(OUT, `${file}.webp`), Buffer.from(data, 'base64'));
}
await browser.close();
console.log(`Готово: ${Object.keys(NAMES).length} картинок в ${OUT}`);
