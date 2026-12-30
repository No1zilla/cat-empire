import { RUBY_AD_REWARD } from '../config/rubyShop.js';
import { Panel, button, centered, icon, label, rays, UI, CONTENT_W } from './kit.js';

/** Не хватило рубинов: лавка или ролик. */
export class OutOfRubiesModal extends Panel {
  constructor(app, { onBuy, onWatchAd, onClose } = {}) {
    super(app, { title: 'НУЖНЫ РУБИНЫ', height: 410, onClose });
    this.onBuy = onBuy || (() => {});
    this.onWatchAd = onWatchAd || (() => {});
    this.zIndex = 9999998;
    this.refresh();
  }

  draw(content) {
    const shine = rays(92);
    shine.position.set(CONTENT_W / 2, 92);
    const gem = icon('ruby', 120);
    gem.position.set(CONTENT_W / 2, 92);
    content.addChild(shine, gem);
    centered(content, label('Рубинов не хватает. Загляни в лавку или посмотри ролик.', {
      size: 15, wrap: CONTENT_W - 40, align: 'center'
    }), 186);
    content.addChild(button(20, 236, CONTENT_W - 40, 54, 'В лавку', UI.green, () => {
      this.close();
      this.onBuy();
    }, { size: 19 }));
    content.addChild(button(70, 300, CONTENT_W - 140, 42, `+${RUBY_AD_REWARD} за ролик`, UI.purple, () => {
      this.close();
      this.onWatchAd();
    }, { glyph: 'video' }));
  }
}

export default OutOfRubiesModal;
