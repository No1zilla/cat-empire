import { Container } from 'pixi.js';
import { UIUtils } from '../utils/UIUtils.js';
import UIIcons from '../utils/UIIcons.js';
import { dailyQuestsService } from '../game/DailyQuests.js';
import { eventBus } from '../utils/EventBus.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { Panel, button, card, centered, icon, label, progressBar, UI, CONTENT_W } from './kit.js';

/** Задания дня. */
export class DailyQuestsModal extends Panel {
  constructor(app, economy, onClose) {
    super(app, { title: 'ЗАДАНИЯ ДНЯ', height: 420, onClose });
    this.economy = economy;
    this.refresh();
  }

  draw(content) {
    centered(content, label('Новые задания — каждый день в полночь', { size: 14, fill: UI.dim }), 0);
    dailyQuestsService.getState().quests.forEach((quest, index) => {
      const done = quest.progress >= quest.target;
      const box = new Container();
      box.position.set(0, 28 + index * 106);
      box.addChild(card(CONTENT_W, 96, { highlight: done && !quest.claimed }));

      const gem = icon('ruby', 40);
      gem.position.set(36, 36);
      const reward = label(`+${quest.rewardGems}`, { size: 16, weight: '900', fill: UI.gold });
      reward.anchor.set(0.5);
      reward.position.set(36, 72);
      box.addChild(gem, reward);

      const title = label(quest.title, { size: 16, weight: '900', fit: CONTENT_W - 84 });
      title.position.set(72, 14);
      box.addChild(title);

      const barW = done ? CONTENT_W - 196 : CONTENT_W - 90;
      const bar = progressBar(barW, 22, quest.progress / quest.target, quest.claimed ? 0xb08d68 : 0x2fbf6b);
      bar.position.set(72, 52);
      const count = label(`${Math.min(quest.progress, quest.target)} / ${quest.target}`, { size: 13, weight: '900' });
      count.anchor.set(0.5);
      count.position.set(72 + barW / 2, 63);
      box.addChild(bar, count);

      if (quest.claimed) {
        const tick = UIIcons.check(38, 0x2fbf6b);
        tick.position.set(CONTENT_W - 78, 42);
        box.addChild(tick);
      } else if (done) {
        box.addChild(button(CONTENT_W - 112, 42, 100, 42, 'Забрать', UI.green, () => this._claim(quest.id)));
      }
      content.addChild(box);
    });
  }

  _claim(questId) {
    const quest = dailyQuestsService.claim(questId);
    if (!quest) return;
    if (this.economy) this.economy.addGems(quest.rewardGems);
    eventBus.emit('REWARD_CLAIMED', quest);
    eventTracker.track('quest_claimed', { quest_id: quest.id, gems: quest.rewardGems });
    UIUtils.showToast(this.app.stage, `+${UIUtils.formatRubies(quest.rewardGems)} за задание!`);
    this.refresh();
  }
}

export default DailyQuestsModal;
