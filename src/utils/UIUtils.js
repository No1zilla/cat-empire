import { Container, Graphics, Text, TextStyle, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { glossyButton, shade } from './PaintedUI.js';
import { artSprite } from './art.js';

export const UIUtils = {
  /**
   * Рисует премиальную 3D монету со звездой внутри
   * @param {number} radius - размер монеты
   * @returns {Container}
   */
  createCoinIcon: (radius = 12) => {
    const container = new Container();
    const art = artSprite('icon_coin', radius * 2.3);
    if (art) {
      container.addChild(art);
      return container;
    }

    // Тень (чтобы монета читалась на любом фоне)
    const shadow = new Graphics();
    shadow.circle(0, 3, radius);
    shadow.fill({ color: 0x000000, alpha: 0.4 });
    container.addChild(shadow);

    // Внешний ободок (тёмное золото)
    const rim = new Graphics();
    rim.circle(0, 0, radius);
    rim.fill(0xb87c00);
    container.addChild(rim);

    // Внутренняя часть (светлое золото/жёлтый)
    const inner = new Graphics();
    inner.circle(0, 0, radius * 0.85);
    inner.fill(0xffd700);
    container.addChild(inner);

    // Внутреннее кольцо (блик на границе)
    const innerRing = new Graphics();
    innerRing.circle(0, 0, radius * 0.75);
    innerRing.stroke({ color: 0xffea75, width: radius * 0.1 });
    container.addChild(innerRing);

    // Звезда в центре
    const star = new Graphics();
    // Функция рисования звезды в Pixi: drawStar(x, y, points, radius, innerRadius, rotation)
    // Если drawStar нет в текущей версии, нарисуем руками 5-конечную звезду:
    const spikes = 5;
    const outerRadius = radius * 0.4;
    const innerRadius = radius * 0.2;
    star.moveTo(0, -outerRadius);
    for (let i = 0; i < spikes; i++) {
      let angle = (i * 2 * Math.PI) / spikes - Math.PI / 2;
      let nextAngle = ((i + 1) * 2 * Math.PI) / spikes - Math.PI / 2;
      let midAngle = angle + Math.PI / spikes;
      star.lineTo(Math.cos(midAngle) * innerRadius, Math.sin(midAngle) * innerRadius);
      star.lineTo(Math.cos(nextAngle) * outerRadius, Math.sin(nextAngle) * outerRadius);
    }
    star.fill(0xffa500); // Оранжевая звезда
    // Тень от звезды
    star.stroke({ color: 0xb87c00, width: 1 });
    container.addChild(star);

    // Главный блик (полумесяц сверху слева)
    const shine = new Graphics();
    shine.arc(0, 0, radius * 0.65, Math.PI, Math.PI * 1.5);
    shine.stroke({ color: 0xffffff, width: radius * 0.2, alpha: 0.8, cap: 'round' });
    container.addChild(shine);

    return container;
  },

  /**
   * Рисует объёмный 3D огранённый рубин (красный, не голубой 💎)
   * @param {number} size - размер
   * @returns {Container}
   */
  createGemIcon: (size = 11) => {
    const container = new Container();
    const art = artSprite('icon_ruby', size * 2.3);
    if (art) {
      container.addChild(art);
      return container;
    }

    const shadow = new Graphics();
    shadow.ellipse(0, size + 2, size * 0.8, size * 0.3);
    shadow.fill({ color: 0x000000, alpha: 0.4 });
    container.addChild(shadow);

    const g = new Graphics();

    g.poly([-size, -size * 0.3, 0, size, size, -size * 0.3]);
    g.fill(0xb71c1c);

    g.poly([-size, -size * 0.3, -size * 0.6, -size, size * 0.6, -size, size, -size * 0.3]);
    g.fill(0xe53935);

    g.poly([-size * 0.4, -size * 0.3, 0, size, size * 0.4, -size * 0.3, 0, -size]);
    g.fill(0xff5252);

    g.poly([-size, -size * 0.3, -size * 0.6, -size, -size * 0.4, -size * 0.3]);
    g.fill(0x7f0000);

    g.poly([size, -size * 0.3, size * 0.6, -size, size * 0.4, -size * 0.3]);
    g.fill(0xff8a80);

    g.moveTo(-size * 0.3, -size * 0.7);
    g.lineTo(0, -size * 0.9);
    g.lineTo(size * 0.3, -size * 0.7);
    g.stroke({ color: 0xffffff, width: 1.5, alpha: 0.9, cap: 'round' });

    container.addChild(g);
    return container;
  },

  /**
   * Подпись валюты в UI: «5 рубинов», «+1 рубин». Без голубого 💎.
   */
  /** Русское окончание по числу: 1 слияние, 2 слияния, 5 слияний. */
  plural(amount, one, few, many) {
    const abs = Math.abs(Math.trunc(Number(amount) || 0));
    const mod10 = abs % 10;
    const mod100 = abs % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    return mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20) ? few : many;
  },

  formatRubies(amount, signed = false) {
    const num = Math.trunc(Number(amount) || 0);
    const abs = Math.abs(num);
    const mod10 = abs % 10;
    const mod100 = abs % 100;
    let word = 'рубинов';
    if (mod10 === 1 && mod100 !== 11) word = 'рубин';
    else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) word = 'рубина';
    const sign = signed && num > 0 ? '+' : (num < 0 ? '−' : '');
    return `${sign}${abs} ${word}`;
  },

  /**
   * Рисует сочную неоновую зелёную стрелку вверх ⬆️ (без серого смайлика)
   * @param {number} size
   * @returns {Container}
   */
  createUpArrowIcon: (size = 9) => {
    const container = new Container();

    // Тень стрелки
    const shadow = new Graphics();
    shadow.poly([0, -size + 2, -size * 0.7, 1, -size * 0.3, 1, -size * 0.3, size + 2, size * 0.3, size + 2, size * 0.3, 1, size * 0.7, 1]);
    shadow.fill({ color: 0x000000, alpha: 0.4 });
    container.addChild(shadow);

    const arrow = new Graphics();
    // Наконечник треугольник + хвостик
    arrow.poly([
      0, -size,
      -size * 0.75, 0,
      -size * 0.3, 0,
      -size * 0.3, size,
      size * 0.3, size,
      size * 0.3, 0,
      size * 0.75, 0
    ]);
    arrow.fill(0x2ecc71); // Изумрудно-зеленый неон
    arrow.stroke({ color: 0xffffff, width: 1.2, alpha: 0.8 });
    container.addChild(arrow);

    return container;
  },

  /**
   * Векторный 3D Кошачий Домик с ушками на крыше 🏰
   */
  createCatHouseIcon: (size = 10) => {
    const container = new Container();

    const shadow = new Graphics();
    shadow.poly([-size, 2, 0, -size * 0.8 + 2, size, 2, size * 0.7, size + 2, -size * 0.7, size + 2]);
    shadow.fill({ color: 0x000000, alpha: 0.35 });
    container.addChild(shadow);

    const g = new Graphics();

    // Ушки на крыше
    g.poly([-size * 0.7, -size * 0.4, -size * 0.4, -size * 1.1, -size * 0.1, -size * 0.4]);
    g.fill(0xff7675);
    g.poly([size * 0.1, -size * 0.4, size * 0.4, -size * 1.1, size * 0.7, -size * 0.4]);
    g.fill(0xff7675);

    // Скатная коралловая крыша
    g.poly([-size, 0, 0, -size * 0.85, size, 0]);
    g.fill(0xff5e62);
    g.stroke({ color: 0xffffff, width: 1.2, alpha: 0.9 });

    // Стены домика
    g.roundRect(-size * 0.7, 0, size * 1.4, size * 0.9, 4);
    g.fill(0xffd700);
    g.stroke({ color: 0xb87c00, width: 1 });

    // Арочная дверца
    g.ellipse(0, size * 0.35, size * 0.3, size * 0.45);
    g.fill(0x2d3436);

    container.addChild(g);

    const shine = new Graphics();
    shine.moveTo(-size * 0.6, -size * 0.3);
    shine.lineTo(0, -size * 0.7);
    shine.stroke({ color: 0xffffff, width: 1.2, alpha: 0.8 });
    container.addChild(shine);

    return container;
  },

  /**
   * Векторная 3D Кавайная Розовая Лапка 🐾
   */
  createCatPawIcon: (size = 10) => {
    const container = new Container();

    const shadow = new Graphics();
    shadow.ellipse(0, size * 0.3 + 2, size * 0.8, size * 0.6);
    shadow.fill({ color: 0x000000, alpha: 0.35 });
    container.addChild(shadow);

    const g = new Graphics();
    g.ellipse(0, size * 0.25, size * 0.55, size * 0.45);
    g.fill(0xff7675);
    g.stroke({ color: 0xffffff, width: 1.2, alpha: 0.8 });

    const toeCoords = [
      { x: -size * 0.5, y: -size * 0.3, r: size * 0.2 },
      { x: -size * 0.2, y: -size * 0.6, r: size * 0.22 },
      { x: size * 0.2, y: -size * 0.6, r: size * 0.22 },
      { x: size * 0.5, y: -size * 0.3, r: size * 0.2 }
    ];

    toeCoords.forEach(t => {
      g.circle(t.x, t.y, t.r);
      g.fill(0xff7675);
      g.stroke({ color: 0xffffff, width: 1, alpha: 0.8 });
    });

    container.addChild(g);
    return container;
  },

  /**
   * Универсальное безошибочное форматирование больших чисел (без е+107M экспоненциального оверфлоу)
   */
  formatNumber: (num) => {
    let val = Math.max(0, Number(num) || 0);
    if (!isFinite(val)) return '∞';
    if (val < 1000) return String(Math.floor(val));
    if (val >= 1e93) return '>999az';

    const suffixes = [
      '', 'K', 'M', 'B', 'T', 'aa', 'ab', 'ac', 'ad', 'ae', 'af', 'ag', 'ah', 'ai', 'aj', 'ak', 'al', 'am', 'an', 'ao', 'ap', 'aq', 'ar', 'as', 'at', 'au', 'av', 'aw', 'ax', 'ay', 'az'
    ];

    const exp = Math.floor(Math.log10(val));
    const i = Math.min(suffixes.length - 1, Math.floor(exp / 3));
    if (i === 0) return String(Math.floor(val));

    const mantissa = val / Math.pow(10, i * 3);
    const formatted = mantissa >= 100 ? String(Math.floor(mantissa)) : mantissa.toFixed(1);
    return `${formatted}${suffixes[i]}`;
  },

  /**
   * Рисует сочную глянцевую 3D кнопку с гарантийным срабатыванием кликов на всех устройствах
   */
  createButton: (x, y, width, height, text, color = 0x2ecc71, onClick = () => {}) => {
    const container = new Container();
    container.position.set(x, y);

    const radius = Math.min(16, height / 2.4);
    container.addChild(glossyButton(width, height, color, { radius }));

    // 4. Текст
    const font = CONFIG.FONT_FAMILY || 'Fredoka, sans-serif';
    const btnStyle = new TextStyle({
      fontFamily: font,
      fontSize: 15,
      fontWeight: '900',
      fill: '#ffffff',
      stroke: { color: shade(color, -0.6), width: 3, join: 'round' },
      dropShadow: { color: shade(color, -0.7), alpha: 0.5, blur: 0, distance: 1.5, angle: Math.PI / 2 }
    });
    const label = new Text({ text, style: btnStyle });
    label.anchor.set(0.5);
    label.position.set(width / 2, height / 2);
    // Длинная подпись не должна вылезать за кнопку.
    if (label.width > width - 14) label.scale.set((width - 14) / label.width);
    container.addChild(label);

    container.eventMode = 'static';
    container.cursor = 'pointer';
    container.hitArea = new Rectangle(0, 0, width, height);
    container.interactiveChildren = false;

    let lastClickTime = 0;
    let isProcessing = false;

    const handleTap = async (e) => {
      if (e && typeof e.stopPropagation === 'function') {
        e.stopPropagation();
      }
      const now = Date.now();
      if (isProcessing || now - lastClickTime < 500) return;
      lastClickTime = now;
      isProcessing = true;

      // Визуальный отклик нажатия
      container.scale.set(0.94);
      setTimeout(() => {
        if (!container.destroyed) container.scale.set(1.0);
      }, 90);

      try {
        await onClick(e);
      } catch (err) {
        console.error('Ошибка в обработчике кнопки:', err);
      } finally {
        setTimeout(() => {
          isProcessing = false;
        }, 500);
      }
    };

    container.on('pointertap', handleTap);
    container.on('pointerdown', (e) => {
      if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
    });

    return container;
  },

  /**
   * Показывает аккуратный неплавучий тост-уведомление вверху экрана
   */
  showToast: (stage, text) => {
    if (!stage) return;

    const gameWidth = CONFIG.GAME_WIDTH || 410;
    const style = new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY,
      fontSize: 15,
      fontWeight: '900',
      fill: '#fff3c9',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: 300,
      stroke: { color: 0x2a1250, width: 3, join: 'round' }
    });
    const label = new Text({ text, style });
    label.anchor.set(0.5);
    const toastW = Math.max(180, label.width + 44);
    const toastH = label.height + 22;

    const toast = new Container();
    toast.eventMode = 'none';
    toast.position.set((gameWidth - toastW) / 2, 72);
    toast.zIndex = 99999999;

    const bg = new Graphics();
    bg.roundRect(0, 4, toastW, toastH, 20).fill({ color: 0x000000, alpha: 0.3 });
    bg.roundRect(0, 0, toastW, toastH, 20).fill(0xf0b843);
    bg.roundRect(2.5, 2.5, toastW - 5, toastH - 5, 17.5).fill(0x5b34a0);
    bg.roundRect(6, 5, toastW - 12, toastH * 0.34, 12).fill({ color: 0xffffff, alpha: 0.14 });
    toast.addChild(bg);
    label.position.set(toastW / 2, toastH / 2);
    toast.addChild(label);

    stage.sortableChildren = true;
    stage.addChild(toast);

    setTimeout(() => {
      if (toast.parent) toast.parent.removeChild(toast);
      toast.destroy({ children: true });
    }, 2200);
  }
};
