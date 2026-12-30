/** Одно предложение в момент нехватки: крупная картинка, цена, выход в лавку. */
import { openPanel, button, label, icon, rays, centered, UI, CONTENT_W } from './kit.js';
import { purchaseWithFeedback, priceLabel } from './RubyShopModal.js';
import { eventTracker } from '../analytics/EventTracker.js';

export function openOffer(app, economy, product, { onGranted = () => {}, onMore, reason = '' } = {}) {
  eventTracker.track('offer_shown', { pack: product.id, reason });
  return openPanel(app, {
    title: product.title.toUpperCase(),
    height: 470,
    render: (content, _tab, panel) => {
      const shine = rays(125);
      shine.position.set(CONTENT_W / 2, 120);
      const pic = icon(product.icon, 190);
      pic.position.set(CONTENT_W / 2, 118);
      content.addChild(shine, pic);
      centered(content, label(product.hint, { size: 17, weight: '900', wrap: CONTENT_W - 30, align: 'center' }), 236);
      content.addChild(button(20, 288, CONTENT_W - 40, 58, `Забрать за ${priceLabel(product)}`, UI.green, async () => {
        const result = await purchaseWithFeedback(panel, product.id, economy, onGranted);
        if (result && result.status === 'ok') panel.close();
      }, { size: 18 }));
      content.addChild(button(80, 356, CONTENT_W - 160, 38, 'Другие наборы', UI.grey, () => {
        panel.close();
        if (onMore) onMore();
      }, { size: 13 }));
    }
  });
}
