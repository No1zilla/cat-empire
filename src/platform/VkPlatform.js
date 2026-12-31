/**
 * VK за контрактом Platform (TASK-110).
 *
 * ВАЖНО: это обёртка, а не переписывание. Каждый метод дёргает ровно тот код,
 * который работал в проде до появления шва — те же таймауты, те же фолбэки, те же
 * формы ответа. Умный рефакторинг «по дороге» здесь запрещён: иначе при регрессии
 * не отличить «шов сломал» от «и так было сломано». Наводить порядок внутри
 * VKBridge.js можно потом, отдельным коммитом, с тестами на руках.
 *
 * Зависимости принимаются через конструктор — чтобы тест мог подсунуть заглушку
 * вместо живого vk-bridge, которому нужен браузер.
 */
import { Platform } from './Platform.js';
import { VKService } from '../vk/VKBridge.js';
import { showRewardedAd, showDesktopBannerAd, preloadRewardedAd } from '../api/vkAds.js';
import { vkIdentity } from '../services/VkIdentity.js';
import { isDesktopVK } from '../services/PlatformService.js';
import { VK_GROUP_ID } from '../config/vkCommunity.js';

export class VkPlatform extends Platform {
  constructor(deps = {}) {
    super();
    this.service = deps.service || new VKService();
    this.ads = deps.ads || { showRewardedAd, showDesktopBannerAd, preloadRewardedAd };
    this.identity = deps.identity || vkIdentity;
    this.isDesktopVk = deps.isDesktopVK || isDesktopVK;
    this.groupId = deps.groupId !== undefined ? deps.groupId : VK_GROUP_ID;
  }

  get id() {
    return 'vk';
  }

  get capabilities() {
    return {
      ads: true,
      // Баннер VK живёт только на десктопе — на мобильном его просто нет.
      banner: this.isDesktop(),
      payments: true,
      invite: true,
      wallPost: true,
      community: Boolean(this.groupId),
      haptics: true,
      subscriptions: true
    };
  }

  async init() {
    // Отступы приходят событием VKWebAppUpdateConfig — прокидываем их в свой канал.
    this.service.onInsets = (next) => this._setInsets(next);
    const result = await this.service.init();
    this._setInsets(this.service.lastInsets);
    this.ads.preloadRewardedAd?.();
    return result;
  }

  async getUserInfo() {
    return this.service.getUserInfo();
  }

  async getUserId() {
    return this.identity.getVkUserId();
  }

  persistProfile(info) {
    return this.identity.persistProfile(info);
  }

  readProfile() {
    return this.identity.readProfile();
  }

  async storageGet(keys) {
    return this.service.storageGet(keys);
  }

  async storageSet(key, value) {
    return this.service.storageSet(key, value);
  }

  async showRewardedAd() {
    const result = await this.ads.showRewardedAd();
    this.ads.preloadRewardedAd?.(); // следующий ролик грузим заранее
    return result;
  }

  async showBannerAd() {
    return this.ads.showDesktopBannerAd();
  }

  /**
   * Касса VK. Возвращает результат КАК ЕСТЬ и намеренно НЕ трогает реестр заказов:
   * сжигать заказ можно только после подтверждённой выдачи, а знает об этом
   * вызывающий код (см. src/game/orderLedger.js). Раньше пометка жила внутри
   * покупки — из-за этого оплаченные рубины пропадали без возможности повтора.
   */
  async purchase(itemId) {
    const res = await this.service.showOrderBox(itemId);
    if (!res || res.cancelled) return { ok: false, cancelled: true };
    if (res.unavailable) return { ok: false, unavailable: true };
    if (!res.success) return { ok: false };
    return { ok: true, orderId: res.orderId || `${itemId}:${Date.now()}`, res: res.res };
  }

  async subscription(action, params) {
    return this.service.showSubscriptionBox(action, params);
  }

  async share(link) {
    return this.service.shareLink(link);
  }

  async sharePost(message) {
    return this.service.sharePost(message);
  }

  async invite() {
    return this.service.showInviteBox();
  }

  async showFriendsTop(level) {
    return this.service.showLeaderBoard(level);
  }

  async shareStory(level) {
    return this.service.showStory(level);
  }

  async hideBannerAd() {
    return this.service.hideBanner();
  }

  async pickFriends() {
    return this.service.pickFriends();
  }

  async allowNotifications() {
    return this.service.allowNotifications();
  }

  async addToFavorites() {
    return this.service.addToFavorites();
  }

  referrerId() {
    const hash = typeof window !== 'undefined' && window.location ? String(window.location.hash || '') : '';
    const match = hash.match(/ref_([0-9]+)/);
    return match ? match[1] : '';
  }

  async joinCommunity(groupId) {
    return this.service.joinGroup(groupId !== undefined ? groupId : this.groupId);
  }

  haptic(style = 'medium') {
    return this.service.triggerHaptic(style);
  }

  isDesktop() {
    return Boolean(this.isDesktopVk());
  }
}

export default VkPlatform;
