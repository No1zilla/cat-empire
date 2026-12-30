import { UIUtils } from '../utils/UIUtils.js';
import { getPlatform } from '../platform/index.js';
import { isAdUserClosed } from '../api/vkAds.js';
import { eventTracker } from '../analytics/EventTracker.js';
import { grantOfflineCoins, persistOfflineClaim, resolveOfflinePayout } from '../game/offlineClaim.js';
import { watchAd } from '../game/rewards.js';
import { vault } from '../game/Vault.js';
import { Panel, button, card, catPic, centered, icon, label, rays, UI, CONTENT_W } from './kit.js';

/** Доход, который накопился без игрока: забрать как есть или втрое за ролик. */
export class OfflineEarningsModal extends Panel {
  constructor(app, economy, baseCoins, offlineMinutes = 5, onClaimed) {
    super(app, { title: 'С ВОЗВРАЩЕНИЕМ!', height: 500 });
    this.economy = economy;
    this.baseCoins = Math.max(10, Math.round(baseCoins || 0));
    this.tripleCoins = Math.round(this.baseCoins * 3);
    this.offlineMinutes = Math.max(1, Math.round(offlineMinutes || 1));
    this.onClaimed = onClaimed || (() => {});
    this.refresh();
  }

  draw(content) {
    const shine = rays(110);
    shine.position.set(CONTENT_W / 2, 110);
    content.addChild(shine);
    const cat = catPic(6, 190) || icon('coin', 150);
    cat.position.set(CONTENT_W / 2, 108);
    content.addChild(cat);

    const hours = Math.floor(this.offlineMinutes / 60);
    const minutes = this.offlineMinutes % 60;
    const time = hours ? `${hours} ч${minutes ? ` ${minutes} мин` : ''}` : `${minutes} мин`;
    centered(content, label(`Котики трудились без тебя ${time}`, { size: 15, fill: UI.dim }), 212);

    const plate = card(CONTENT_W - 60, 56, { highlight: true });
    plate.position.set(30, 238);
    const sum = label(`+${this._formatNum(this.baseCoins)}`, { size: 28, weight: '900' });
    sum.anchor.set(0.5);
    sum.position.set(CONTENT_W / 2 + 20, 265);
    const coin = icon('coin', 42);
    coin.position.set(sum.x - sum.width / 2 - 28, 265);
    content.addChild(plate, sum, coin);

    content.addChild(button(10, 310, CONTENT_W - 20, 58, `Забрать ×3: ${this._formatNum(this.tripleCoins)}`, UI.green, () => this._handleClaim(true), {
      size: 19, glyph: vault.has('noads') ? undefined : 'video'
    }));
    content.addChild(button(80, 380, CONTENT_W - 160, 42, `Забрать ${this._formatNum(this.baseCoins)}`, UI.grey, () => this._handleClaim(false)));
  }

  /** Крестик не должен сжигать накопленное: закрыл — получил обычную сумму. */
  close() {
    this._handleClaim(false);
  }

  _formatNum(n) {
    return UIUtils.formatNumber(n);
  }

  async _handleClaim(isTriple = false) {
    if (this._isClaiming) return;
    this._isClaiming = true;

    let adSuccess = true;
    if (isTriple) {
      const hasBridge = getPlatform().capabilities.ads;
      if (hasBridge) {
        this.toast('Ищем ролик…');
        eventTracker.trackAdRequested('offline_bonus');
        const adRes = await watchAd();
        if (adRes && adRes.success) {
          eventTracker.trackAdShown('offline_bonus', false);
          eventTracker.trackAdCompleted('offline_bonus', 0);
          adSuccess = true;
        } else {
          const reason = adRes && adRes.reason ? adRes.reason : 'ads_unavailable';
          if (adRes && isAdUserClosed(adRes.reason)) {
            eventTracker.trackAdSkipped('offline_bonus', { error_reason: reason, format: adRes.format || '' });
          } else {
            eventTracker.trackAdFailed('offline_bonus', reason, { format: adRes && adRes.format ? adRes.format : '' });
          }
          this._isClaiming = false;
          const stage = (this.app && this.app.stage) ? this.app.stage : (window.game && window.game.app ? window.game.app.stage : this.parent);
          if (stage) {
            UIUtils.showToast(stage, 'Реклама не открылась. Забери обычные монеты.');
          }
          return;
        }
      }
    }

    const payout = resolveOfflinePayout({
      isTriple,
      adSuccess,
      baseCoins: this.baseCoins,
      tripleCoins: this.tripleCoins
    });
    if (!payout.ok) {
      this._isClaiming = false;
      return;
    }

    const earned = grantOfflineCoins(this.economy, payout.earned);
    eventTracker.trackOfflineBonusClaimed(earned, payout.multiplier, this.offlineMinutes * 60);

    persistOfflineClaim(() => {
      if (typeof window !== 'undefined' && window.game && typeof window.game._syncToCloud === 'function') {
        return window.game._syncToCloud();
      }
      return Promise.resolve();
    });

    const stage = (this.app && this.app.stage) ? this.app.stage : (window.game && window.game.app ? window.game.app.stage : this.parent);
    if (stage) {
      UIUtils.showToast(stage, `+${this._formatNum(earned)} монет`);
    }

    this._close();
    this.onClaimed(earned);
  }

  _close() {
    super.close();
  }
}

export default OfflineEarningsModal;
