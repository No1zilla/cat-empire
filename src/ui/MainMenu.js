import { Container, Graphics, Text, TextStyle, Sprite, FillGradient, Rectangle } from 'pixi.js';
import { CONFIG } from '../config.js';
import { UIUtils } from '../utils/UIUtils.js';
import { getCatTexture } from '../utils/catTextures.js';
import { getArt } from '../utils/art.js';
import { label, card, icon, UI } from './kit.js';
import UIIcons from '../utils/UIIcons.js';

const TILE_W = 92;
const TILE_H = 78;
const TILE_GAP = 6;

/**
 * Главное Стартовое Меню (Соответствие правилу 4.2.10 VK Mini Apps)
 */
export class MainMenu extends Container {
  constructor(app, {
    onPlay,
    onOpenCollection,
    onOpenSettings,
    onOpenDaily,
    onOpenQuests,
    onOpenLeaderboard,
    onInvite,
    onOpenShop,
    onOpenCourt,
    dailyAvailable = false,
    questsClaimable = 0
  }) {
    super();
    this.app = app;
    this.onPlay = onPlay || (() => {});
    this.onOpenCollection = onOpenCollection || (() => {});
    this.onOpenSettings = onOpenSettings || (() => {});
    this.onOpenDaily = onOpenDaily || (() => {});
    this.onOpenQuests = onOpenQuests || (() => {});
    this.onOpenLeaderboard = onOpenLeaderboard || (() => {});
    this.onInvite = onInvite || (() => {});
    this.onOpenShop = onOpenShop || (() => {});
    this.onOpenCourt = onOpenCourt || (() => {});
    this.dailyAvailable = dailyAvailable;
    this.questsClaimable = questsClaimable;

    this._tickerCallback = null;
    this.eventMode = 'static';
    this._draw();
  }

  _draw() {
    this.removeChildren();
    const width = CONFIG.GAME_WIDTH;
    const height = CONFIG.GAME_HEIGHT;
    const tilesY = height - TILE_H * 2 - TILE_GAP - 30;
    const playY = tilesY - 76;
    const heroSize = Math.min(360, playY - 132);
    const heroY = 118 + (playY - 118) / 2;

    this._drawScene(width, height);
    this._drawTitle(width);
    const hero = this._drawHero(heroSize);
    hero.position.set(width / 2, heroY);
    this.addChild(hero);

    let elapsed = 0;
    this._tickerCallback = (ticker) => {
      elapsed += ticker.deltaTime * 0.04;
      hero.y = heroY + Math.sin(elapsed) * 5;
    };
    this.app.ticker.add(this._tickerCallback);

    const play = UIUtils.createButton(width / 2 - 130, playY, 260, 62, 'ИГРАТЬ', 0x35c46a, () => this.onPlay());
    const caption = play.children.find((c) => c instanceof Text);
    if (caption) caption.style.fontSize = 26;
    this.addChild(play);

    const tiles = [
      { text: 'Подарок', art: 'gift', tap: () => this.onOpenDaily(), badge: this.dailyAvailable },
      { text: 'Квесты', art: 'coin', tap: () => this.onOpenQuests(), badge: this.questsClaimable > 0 },
      { text: 'Топ', art: 'trophy', tap: () => this.onOpenLeaderboard() },
      { text: 'Лавка', art: 'chest', tap: () => this.onOpenShop() },
      { text: 'Друзья', cat: 2, tap: () => this.onInvite() },
      { text: 'Котопедия', cat: 9, tap: () => this.onOpenCollection() },
      { text: 'Паблик', art: 'clan', tap: () => this.onOpenCourt() },
      { text: 'Настройки', gear: true, tap: () => this.onOpenSettings() }
    ];
    const startX = (width - TILE_W * 4 - TILE_GAP * 3) / 2;
    tiles.forEach((tile, i) => {
      const node = this._tile(tile);
      node.position.set(startX + (i % 4) * (TILE_W + TILE_GAP), tilesY + Math.floor(i / 4) * (TILE_H + TILE_GAP));
      this.addChild(node);
    });

    const footer = label(`v${CONFIG.VERSION}`, { size: 10, fill: '#c9bdf0' });
    footer.anchor.set(0.5);
    footer.position.set(width / 2, height - 14);
    this.addChild(footer);
  }

  _drawScene(width, height) {
    const base = new Graphics();
    base.rect(0, 0, width, height).fill(0x241650);
    this.addChild(base);

    const court = getArt('bg_court');
    if (court) {
      const sky = new Sprite(court);
      sky.anchor.set(0.5, 0);
      sky.scale.set(Math.max(width / court.width, height / court.height));
      sky.position.set(width / 2, 0);
      this.addChild(sky);
    }

    // Низ темнеет, чтобы плитки читались на любом фоне.
    const shade = new FillGradient({ type: 'linear', start: { x: 0, y: 0 }, end: { x: 0, y: 1 }, textureSpace: 'local' });
    shade.addColorStop(0, 'rgba(36,22,80,0.15)');
    shade.addColorStop(0.55, 'rgba(36,22,80,0.25)');
    shade.addColorStop(1, 'rgba(36,22,80,0.9)');
    const veil = new Graphics();
    veil.rect(0, 0, width, height).fill(shade);
    this.addChild(veil);
  }

  _drawTitle(width) {
    const line = (text, size, y) => {
      const node = new Text({
        text,
        style: new TextStyle({
          fontFamily: CONFIG.FONT_FAMILY,
          fontSize: size,
          fontWeight: '900',
          fill: '#ffe27a',
          stroke: { color: '#4a1d6e', width: 7, join: 'round' },
          dropShadow: { color: '#1a0833', alpha: 0.6, blur: 2, distance: 4, angle: Math.PI / 2 },
          padding: 10
        })
      });
      node.anchor.set(0.5);
      node.position.set(width / 2, y);
      this.addChild(node);
    };
    line('ИМПЕРИЯ', 36, 46);
    line('КОТИКОВ', 46, 90);
  }

  _drawHero(size) {
    const holder = new Container();
    const art = getArt('keyart');
    if (art) {
      const frame = new Graphics();
      frame.roundRect(-size / 2 - 6, -size / 2 - 2, size + 12, size + 12, 34).fill({ color: 0x000000, alpha: 0.3 });
      frame.roundRect(-size / 2 - 6, -size / 2 - 6, size + 12, size + 12, 34).fill(0xf3bd45);
      holder.addChild(frame);

      const picture = new Sprite(art);
      picture.anchor.set(0.5);
      picture.width = picture.height = size;
      const mask = new Graphics();
      mask.roundRect(-size / 2, -size / 2, size, size, 28).fill(0xffffff);
      picture.mask = mask;
      holder.addChild(picture, mask);
      return holder;
    }
    const texture = getCatTexture(12) || getCatTexture(1);
    if (texture) {
      const cat = new Sprite(texture);
      cat.anchor.set(0.5);
      cat.width = cat.height = size * 0.8;
      holder.addChild(cat);
    }
    return holder;
  }

  _tile({ text, art, cat, gear, tap, badge }) {
    const box = new Container();
    box.addChild(card(TILE_W, TILE_H - 4, { dark: true }));

    if (art) {
      const pic = icon(art, 52);
      pic.position.set(TILE_W / 2, 30);
      box.addChild(pic);
    } else if (cat) {
      const texture = getCatTexture(cat);
      if (texture) {
        const pic = new Sprite(texture);
        pic.anchor.set(0.5);
        pic.width = pic.height = 54;
        pic.position.set(TILE_W / 2, 30);
        box.addChild(pic);
      }
    } else if (gear) {
      const wheel = UIIcons.gear(46);
      wheel.position.set(TILE_W / 2 - 23, 7);
      box.addChild(wheel);
    }

    const name = label(text, { size: 13, fill: UI.white, outline: 0x2a1250 });
    name.anchor.set(0.5);
    name.position.set(TILE_W / 2, TILE_H - 17);
    box.addChild(name);

    if (badge) {
      const dot = new Graphics();
      dot.circle(TILE_W - 9, 9, 7).fill(UI.pink).stroke({ color: 0xffffff, width: 2 });
      box.addChild(dot);
    }

    box.eventMode = 'static';
    box.cursor = 'pointer';
    box.interactiveChildren = false;
    box.hitArea = new Rectangle(0, 0, TILE_W, TILE_H - 4);
    box.on('pointertap', (e) => {
      if (e && e.stopPropagation) e.stopPropagation();
      tap();
    });
    return box;
  }

  destroy(options) {
    if (this._tickerCallback) {
      this.app.ticker.remove(this._tickerCallback);
      this._tickerCallback = null;
    }
    super.destroy(options);
  }
}
