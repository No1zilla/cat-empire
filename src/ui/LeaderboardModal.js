import { Container, Graphics } from 'pixi.js';
import { fetchLeaderboard } from '../api/client.js';
import { formatLeaderName, buildLeaderboardRows } from './leaderboardRows.js';
import { Panel, button, card, catPic, centered, icon, label, UI, CONTENT_W } from './kit.js';

export { formatLeaderName, buildLeaderboardRows };

function currentVkId() {
  try {
    return String(localStorage.getItem('cat_empire_vk_user_id') || '');
  } catch {
    return '';
  }
}

const MEDALS = [0xf6c451, 0xc9d2de, 0xd9925a];

/** Таблица лидеров по уровню лучшего котика. */
export class LeaderboardModal extends Panel {
  constructor(app, playerStats = {}, onClose) {
    super(app, { title: 'ТОП ДВОРА', height: 580, onClose });
    this.playerStats = playerStats;
    this._show('Зовём котов со всего двора…');
    this._start();
  }

  _start() {
    this._load().catch(() => this._show('Топ не загрузился', [], true));
  }

  _show(status, rows = [], retry = false) {
    this._view = { status, rows, retry };
    this.refresh();
  }

  draw(content) {
    const { status, rows, retry } = this._view;
    centered(content, label('У кого самый высокий котик', { size: 14, fill: UI.dim }), 0);
    if (status) {
      const cup = icon('trophy', 130);
      cup.position.set(CONTENT_W / 2, 150);
      content.addChild(cup);
      centered(content, label(status, { size: 17, align: 'center', wrap: CONTENT_W - 40 }), 232);
      if (retry) {
        content.addChild(button(90, 280, CONTENT_W - 180, 48, 'Повторить', UI.blue, () => {
          this._show('Зовём котов со всего двора…');
          this._start();
        }));
      }
    }
    // Десять строк и место самого игрока, если он ниже.
    const step = Math.min(46, (this.contentH - 26) / Math.max(1, rows.length));
    rows.forEach((row, index) => {
      const line = this._line(row, row.rank || index + 1, step - 5);
      line.position.set(0, (status ? 330 : 26) + index * step);
      content.addChild(line);
    });
  }

  _line(row, place, h) {
    const box = new Container();
    box.addChild(card(CONTENT_W, h, { highlight: row.isYou, radius: 12 }));
    const mid = h / 2;
    if (place <= 3) {
      const medal = new Graphics();
      medal.circle(22, mid, Math.min(14, mid - 3)).fill(MEDALS[place - 1]).stroke({ color: 0x8a5a1c, width: 1.5 });
      box.addChild(medal);
    }
    const rank = label(String(place), { size: 15, weight: '900' });
    rank.anchor.set(0.5);
    rank.position.set(22, mid);
    box.addChild(rank);

    const pic = catPic(row.maxCatLevel || 1, h - 4);
    if (pic) {
      pic.position.set(58, mid);
      box.addChild(pic);
    }
    const name = String(row.name || 'Игрок');
    const who = label(row.isYou && name !== 'Ты' ? `${name} · ты` : name, { size: 15, fit: 180 });
    who.anchor.set(0, 0.5);
    who.position.set(82, mid);
    const level = label(`ур. ${row.maxCatLevel || 1}`, { size: 14, fill: UI.gold, weight: '900' });
    level.anchor.set(1, 0.5);
    level.position.set(CONTENT_W - 14, mid);
    box.addChild(who, level);
    return box;
  }

  async _load() {
    let data = await fetchLeaderboard();
    if (!data || !Array.isArray(data.leaderboard)) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      data = await fetchLeaderboard();
    }
    const youVk = String(this.playerStats.vkId || currentVkId() || '');
    const built = buildLeaderboardRows(data, this.playerStats, youVk);
    if (this.destroyed) return;
    if (built.status === 'error') this._show('Топ не загрузился', [], true);
    else this._show(built.status === 'empty' ? 'Пока ты один на вершине' : '', built.rows);
  }
}

export default LeaderboardModal;
