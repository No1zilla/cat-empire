/**
 * Общий вид кнопок ряда Купить / Заполнить / Соединить: приглушённое состояние и подписи.
 * Всё создаётся один раз; состояние меняется видимостью, цветом и текстом.
 */
import { Container, Text, TextStyle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { glossyButton } from '../utils/PaintedUI.js';
import { TEXT_SHIFT } from '../utils/art.js';
import { ACTION_BTN_W, ACTION_BTN_H } from './actionRowLayout.js';

export const TEXT_X = ACTION_BTN_W / 2 + TEXT_SHIFT;
/** Причина, почему кнопка сейчас не сработает. */
export const REASON_COLOR = '#ffe08a';

export function buttonBody(color) {
  return glossyButton(ACTION_BTN_W, ACTION_BTN_H, color, { radius: 14 });
}

export function faceText(size, fill = '#ffffff') {
  const text = new Text({
    text: '',
    style: new TextStyle({
      fontFamily: CONFIG.FONT_FAMILY || 'Fredoka, sans-serif',
      fontSize: size,
      fontWeight: '900',
      fill,
      dropShadow: { color: '#000000', alpha: 0.6, blur: 2, distance: 1 }
    })
  });
  text.anchor.set(0.5, 0.5);
  text.position.set(TEXT_X, 33);
  return text;
}

/** «1.2M ●» по центру своей точки. */
export function priceTag(size, icon, iconRadius) {
  const tag = new Container();
  const text = faceText(size);
  text.anchor.set(0, 0.5);
  text.position.set(0, 0);
  tag.addChild(text, icon);
  tag.x = TEXT_X;
  tag.setPrice = (value) => {
    if (text.text === value) return;
    text.text = value;
    const width = text.width + 3 + iconRadius * 2;
    text.x = -width / 2;
    icon.x = width / 2 - iconRadius;
  };
  return tag;
}

export function dimArt(art, title, muted) {
  if (art) {
    art.tint = muted ? 0xa99db4 : 0xffffff;
    art.alpha = muted ? 0.85 : 1;
  }
  if (title) title.alpha = muted ? 0.82 : 1;
}

/** «через 2 мин» — то же время, что и в подсказке по тапу. */
export function waitShort(economy, cost) {
  return economy.waitText(cost).replace(/^Ещё/, 'через');
}
