import { Container, Graphics } from 'pixi.js';
import { Panel, button, card, catPic, centered, icon, label, UI, CONTENT_W } from './kit.js';
import UIIcons from '../utils/UIIcons.js';
import { UIUtils } from '../utils/UIUtils.js';
import { DAILY_REWARD_TABLE, dailyRewardsService } from '../game/DailyRewards.js';
import { isAdUserClosed } from '../api/vkAds.js';
import { eventBus } from '../utils/EventBus.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { watchAd } from '../game/rewards.js';
import { vault } from '../game/Vault.js';

const TILE_W = 85;
const TILE_H = 112;
const TILE_GAP = 7;

/** Календарь подарков на семь дней. */
export class DailyRewardsModal extends Panel {
  constructor(app, economy, onClaimed, onClose) {
    super(app, { title: 'ПОДАРОК ДНЯ', height: 468, onClose });
    this.economy = economy;
    this.onClaimed = onClaimed || (() => {});
    this._claimedReward = null;
    this.refresh();
  }

  draw(content) {
    const state = dailyRewardsService.getState();
    const streak = state.streak || 0;
    centered(content, label(streak > 0 ? `Ты с нами ${streak} ${UIUtils.plural(streak, 'день', 'дня', 'дней')} подряд` : 'Заходи каждый день — подарки всё лучше', {
      size: 14, fill: UI.dim
    }), 0);

    DAILY_REWARD_TABLE.forEach((reward, index) => {
      const tile = this._tile(reward, index + 1, state);
      tile.position.set((index % 4) * (TILE_W + TILE_GAP), 28 + Math.floor(index / 4) * (TILE_H + TILE_GAP));
      content.addChild(tile);
    });

    const y = 28 + (TILE_H + TILE_GAP) * 2 + 10;
    if (state.claimedToday) {
      centered(content, label('Сегодняшний подарок уже у тебя.\nСледующий ждёт завтра!', { size: 16, fill: UI.income, align: 'center' }), y + 6);
      content.addChild(button(90, y + 66, CONTENT_W - 180, 48, 'Хорошо', UI.green, () => this.close(), { size: 17 }));
      return;
    }
    content.addChild(button(20, y, CONTENT_W - 40, 58, 'Забрать подарок', UI.green, () => this._claim(false), { size: 20 }));
    content.addChild(button(60, y + 68, CONTENT_W - 120, 46, vault.has('noads') ? 'Забрать ×2' : 'Забрать ×2 за ролик', UI.purple, () => this._claim(true), {
      size: 16, glyph: vault.has('noads') ? undefined : 'video'
    }));
  }

  _tile(reward, day, state) {
    const box = new Container();
    const w = day === 7 ? TILE_W * 2 + TILE_GAP : TILE_W;
    const current = day === state.currentDay && !state.claimedToday;
    const past = state.claimedToday ? day <= state.currentDay : day < state.currentDay;
    box.addChild(card(w, TILE_H, { highlight: current || day === 7 }));

    const head = label(`День ${day}`, { size: 13, fill: current ? UI.gold : UI.dim });
    head.anchor.set(0.5, 0);
    head.position.set(w / 2, 6);
    box.addChild(head);

    const size = day === 7 ? 78 : 58;
    const pic = (reward.catLevel && catPic(reward.catLevel, size)) || icon(reward.coins > 0 ? 'coin' : reward.gems > 0 ? 'ruby' : 'gift', size);
    pic.position.set(w / 2, 56);
    box.addChild(pic);

    const amount = reward.catLevel
      ? `Кот ${reward.catLevel} ур.${reward.gems ? ` +${reward.gems}` : ''}`
      : reward.coins > 0 ? reward.label : `${reward.gems}`;
    const prize = label(amount, { size: 15, weight: '900', fit: w - 10 });
    prize.anchor.set(0.5);
    prize.position.set(w / 2, TILE_H - 16);
    box.addChild(prize);
    if (reward.catLevel && reward.gems) {
      const gem = icon('ruby', 18);
      prize.x -= 10;
      gem.position.set(prize.x + prize.width / 2 + 11, TILE_H - 16);
      box.addChild(gem);
    }

    if (past) {
      pic.alpha = 0.45;
      const done = new Graphics();
      done.circle(w / 2, 56, 19).fill(0x2fbf6b).stroke({ color: 0xffffff, width: 3 });
      const tick = UIIcons.check(26, 0xffffff);
      tick.position.set(w / 2 - 13, 43);
      box.addChild(done, tick);
    }
    return box;
  }

  async _claim(doubleWithAd) {
    const before = dailyRewardsService.getState();
    if (!before.canClaim) return;

    let multiplier = 1;
    if (doubleWithAd) {
      eventTracker.trackAdRequested('daily_reward_double');
      const ad = await watchAd();
      if (!ad || !ad.success) {
        const reason = ad && ad.reason ? ad.reason : 'ads_unavailable';
        if (ad && isAdUserClosed(ad.reason)) {
          eventTracker.trackAdSkipped('daily_reward_double', { error_reason: reason, format: ad.format || '' });
        } else {
          eventTracker.trackAdFailed('daily_reward_double', reason, { format: ad && ad.format ? ad.format : '' });
        }
        UIUtils.showToast(this.app.stage, 'Реклама недоступна — обычный подарок');
      } else {
        multiplier = 2;
        eventTracker.trackAdShown('daily_reward_double', false);
        eventTracker.trackAdCompleted('daily_reward_double', before.reward.gems * 2);
      }
    }

    const reward = dailyRewardsService.claim();
    if (!reward) return;

    const coins = (reward.coins || 0) * multiplier;
    const gems = (reward.gems || 0) * multiplier;
    if (this.economy) {
      this.economy.coins += coins;
      this.economy.addGems(gems);
    }

    eventBus.emit('REWARD_CLAIMED', reward);
    eventTracker.track('daily_reward_claimed', {
      day: reward.day,
      coins,
      gems,
      cat_level: reward.catLevel || 0,
      multiplier
    });

    this._claimedReward = { ...reward, coins, gems, multiplier };
    if (typeof this.onClaimed === 'function') {
      this.onClaimed(this._claimedReward);
    }
    this.refresh();
  }
}

export default DailyRewardsModal;
