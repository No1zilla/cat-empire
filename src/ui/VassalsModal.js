import { UIUtils } from '../utils/UIUtils.js';
import { empireMeta } from '../game/EmpireMeta.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { Panel, button, catPic, centered, label, rays, UI, CONTENT_W } from './kit.js';

/** Новая земля открыта: позвать друзей, один раз за награду. */
export class VassalsModal extends Panel {
  constructor(app, economy, onInvite, onClose) {
    super(app, { title: 'СОЗВАТЬ ВАССАЛОВ', height: 440, onClose });
    this.economy = economy;
    this.onInvite = onInvite || (async () => ({ success: false }));
    this.zIndex = 9999999;
    this.refresh();
  }

  draw(content) {
    const shine = rays(105);
    shine.position.set(CONTENT_W / 2, 100);
    content.addChild(shine);
    [[2, -92, 118, 110], [4, 92, 118, 110], [9, 0, 100, 160]].forEach(([level, dx, y, size]) => {
      const cat = catPic(level, size);
      if (!cat) return;
      cat.position.set(CONTENT_W / 2 + dx, y);
      content.addChild(cat);
    });
    centered(content, label('Вторая земля взята! Позови котов с соседних дворов и получи 10 рубинов. Один раз.', {
      size: 15, wrap: CONTENT_W - 30, align: 'center'
    }), 194);
    content.addChild(button(10, 262, CONTENT_W - 20, 56, 'Созвать', UI.green, () => this._invite(), { size: 20 }));
    content.addChild(button(90, 328, CONTENT_W - 180, 40, 'Позже', UI.grey, () => this.close(), { size: 14 }));
  }

  async _invite() {
    const stage = this.app && this.app.stage ? this.app.stage : this.parent;
    const result = await this.onInvite();
    if (result && result.success && !result.simulated) {
      if (this.economy) this.economy.addGems(10);
      empireMeta.markVassalsSummoned();
      eventTracker.track('vassals_summoned', { reward_gems: 10 });
      if (stage) UIUtils.showToast(stage, `Вассалы услышали. +${UIUtils.formatRubies(10)}`);
      this.close();
    } else if (result && result.simulated) {
      if (stage) UIUtils.showToast(stage, 'Приглашения доступны внутри VK');
    } else if (stage) {
      UIUtils.showToast(stage, 'Приглашение отменено');
    }
  }
}

export default VassalsModal;
