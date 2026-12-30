/** Нарисованный арт из public/assets/v2. Не доехал — вызывающий рисует фигурами. */
import { Assets, Sprite } from 'pixi.js';
import { publicAsset } from './publicAsset.js';

export const ART_NAMES = [
  'icon_coin', 'icon_ruby', 'icon_chest', 'icon_piggy', 'icon_gift', 'icon_crown', 'icon_clan', 'icon_trophy', 'icon_cards',
  'bg_meadow', 'bg_dunes', 'keyart',
  'bg_court', 'wood', 'cushion', 'icon_basket', 'icon_litter', 'icon_bolt'
];

const loaded = {};

export async function loadArt(names = ART_NAMES) {
  await Promise.all(names.map(async (name) => {
    try {
      loaded[name] = await Assets.load(publicAsset(`assets/v2/${name}.webp`));
    } catch (e) {
      console.warn('art missing:', name);
    }
  }));
  return loaded;
}

export function getArt(name) {
  return loaded[name] || null;
}

/** Значок на кнопке действия: крупный, слева, чуть выступает вверх. Подпись сдвигают на TEXT_SHIFT. */
export const TEXT_SHIFT = 12;
export function addButtonArt(parent, name) {
  const art = artSprite(name, 40);
  if (art) {
    art.position.set(19, 20);
    parent.addChild(art);
  }
  return art;
}

/** Спрайт, вписанный в квадрат size, с якорем в центре. */
export function artSprite(name, size) {
  const texture = getArt(name);
  if (!texture) return null;
  const sprite = new Sprite(texture);
  sprite.anchor.set(0.5);
  sprite.scale.set(size / Math.max(texture.width, texture.height));
  return sprite;
}
