/** Одно предложение в момент нехватки: крупная картинка, цена, выход в лавку. */
import { openPanel, button, label, icon, card, UI, CONTENT_W } from './kit.js';
import { purchaseWithFeedback, priceLabel } from './RubyShopModal.js';
import { eventTracker } from '../analytics/EventTracker.js';

export function openOffer(app, economy, product, { onGranted = () => {}, onMore, reason = '' } = {}) {
  eventTracker.track('offer_shown', { pack: product.id, reason });
  return openPanel(app, {
    title: product.title.toUpperCase(),
    height: 430,
    render: (content, _tab, panel) => {
      content.addChild(card(CONTENT_W, 210, { highlight: true }));
      const pic = icon(product.icon, 150);
      pic.position.set(CONTENT_W / 2, 88);
      content.addChild(pic);
      const hint = label(product.hint, { size: 16, fill: UI.gold, wrap: CONTENT_W - 30, align: 'center' });
      hint.anchor.set(0.5);
      hint.position.set(CONTENT_W / 2, 182);
      content.addChild(hint);
      content.addChild(button(20, 228, CONTENT_W - 40, 58, `Забрать за ${priceLabel(product)}`, UI.green, async () => {
        const result = await purchaseWithFeedback(panel, product.id, economy, onGranted);
        if (result && result.status === 'ok') panel.close();
      }, { size: 18 }));
      content.addChild(button(80, 298, CONTENT_W - 160, 38, 'Другие наборы', UI.grey, () => {
        panel.close();
        if (onMore) onMore();
      }, { size: 13 }));
    }
  });
}
