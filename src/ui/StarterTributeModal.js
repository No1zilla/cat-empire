import { UIUtils } from '../utils/UIUtils.js';
import { STARTER_TRIBUTE, empireMeta } from '../game/EmpireMeta.js';
import { buyProduct, PURCHASE_MESSAGES } from '../game/purchase.js';
import { AdModal } from './AdModal.js';
import { RUBY_AD_REWARD } from '../config/rubyShop.js';
import { OFFERS } from '../config/shopCatalog.js';
import { priceLabel } from './RubyShopModal.js';
import { Panel, button, centered, icon, label, rays, UI, CONTENT_W } from './kit.js';

export class StarterTributeModal extends Panel {
  constructor(app, economy, onGranted, onClose) {
    super(app, { title: 'ЛАРЕЦ ПЕРВОГО ТРОНА', height: 520, onClose });
    this.economy = economy;
    this.onGranted = onGranted || (() => {});
    this._busy = false;
    this.zIndex = 9999999;
    this.refresh();
  }

  draw(content) {
    const shine = rays(135);
    shine.position.set(CONTENT_W / 2, 130);
    const chest = icon('chest', 200);
    chest.position.set(CONTENT_W / 2, 125);
    content.addChild(shine, chest);

    const perks = [['ruby', '80 рубинов'], ['bolt', 'час дохода ×2']];
    perks.forEach(([art, text], i) => {
      const x = i * (CONTENT_W / 2);
      const pic = icon(art, 34);
      pic.position.set(x + 30, 258);
      const what = label(text, { size: 17, weight: '900', fit: 125 });
      what.anchor.set(0, 0.5);
      what.position.set(x + 52, 258);
      content.addChild(pic, what);
    });
    centered(content, label('Только один раз', { size: 14, fill: UI.gold }), 282);

    content.addChild(button(10, 310, CONTENT_W - 20, 60, `Открыть за ${priceLabel(OFFERS.starter)}`, UI.green, () => this._buy(), { size: 20 }));
    const half = (CONTENT_W - 28) / 2;
    content.addChild(button(10, 384, half, 44, `+${RUBY_AD_REWARD} за ролик`, UI.purple, () => this._watchAd(), { size: 14, glyph: 'video' }));
    content.addChild(button(18 + half, 384, half, 44, 'Потом', UI.grey, () => {
      empireMeta.deferStarter();
      this.close();
    }, { size: 14 }));
  }

  _watchAd() {
    const stage = this.app && this.app.stage ? this.app.stage : this.parent;
    if (!stage) return;
    stage.sortableChildren = true;
    const modal = new AdModal(this.app, this.economy, () => {
      this.onGranted();
      this.close();
    }, RUBY_AD_REWARD, 'Получение рубинов через:');
    modal.zIndex = 9999999;
    stage.addChild(modal);
  }

  async _buy() {
    if (this._busy || !empireMeta.starterOpen) return;
    this._busy = true;
    const stage = this.app && this.app.stage ? this.app.stage : this.parent;
    const toast = (text) => { if (stage) UIUtils.showToast(stage, text); };
    try {
      const { status } = await buyProduct(STARTER_TRIBUTE.id, { economy: this.economy });
      if (status !== 'ok') {
        toast(PURCHASE_MESSAGES[status] || PURCHASE_MESSAGES.failed);
        if (status === 'unsaved') this.close();
        return;
      }
      toast('Кото-Бог дал ларец. +80 рубинов и час ×2');
      this.onGranted();
      this.close();
    } finally {
      this._busy = false;
    }
  }
}

export default StarterTributeModal;
