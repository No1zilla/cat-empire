/** Нарисованный мир за игровым полем. Арт не доехал — остаётся небо из фигур. */
import { Sprite } from 'pixi.js';
import { CONFIG } from '../config.js';
import { getArt } from '../utils/art.js';

let sprite = null;
let world = 1;

export function paintBackdrop() {
  const texture = world >= 2 ? getArt('bg_dunes') : getArt('bg_court') || getArt('bg_meadow');
  if (!sprite || sprite.destroyed || !texture) return;
  sprite.texture = texture;
  sprite.scale.set(Math.max(CONFIG.GAME_WIDTH / texture.width, CONFIG.GAME_HEIGHT / texture.height));
  sprite.position.set(CONFIG.GAME_WIDTH / 2, CONFIG.GAME_HEIGHT);
}

export function attachBackdrop(parent) {
  sprite = new Sprite();
  sprite.anchor.set(0.5, 1);
  parent.addChild(sprite);
  paintBackdrop();
}

export function setBackdropWorld(index) {
  world = Number(index) || 1;
  paintBackdrop();
}
