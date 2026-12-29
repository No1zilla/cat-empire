// Everything that talks to VK. Outside VK the game still runs: links are copied, ads are unavailable.
import bridge from '@vkontakte/vk-bridge';

export const inVk = bridge.isEmbedded();
const query = new URLSearchParams(location.search);

async function send(method, params) {
  if (!inVk) return null;
  try {
    return await bridge.send(method, params);
  } catch {
    return null;
  }
}

export async function init() {
  await send('VKWebAppInit');
  const user = await send('VKWebAppGetUserInfo');
  return { name: user?.first_name || 'Игрок', photo: user?.photo_100 || '' };
}

/** What this player was opened with: a challenge payload, a recording id, or an inviter. */
export function incoming() {
  const hash = new URLSearchParams(location.hash.slice(1));
  return { payload: hash.get('c') ?? '', game: hash.get('g') ?? '', fight: hash.get('f') ?? '', ref: hash.get('r') ?? '' };
}

export function link(hash) {
  const appId = Number(query.get('vk_app_id'));
  const base = appId ? `https://vk.com/app${appId}` : location.origin + location.pathname;
  return hash ? `${base}#${hash}` : base;
}

/** @returns {Promise<'shared'|'copied'|'failed'>} */
export async function share(url) {
  if (inVk) return (await send('VKWebAppShare', { link: url })) ? 'shared' : 'failed';
  try {
    await navigator.clipboard.writeText(url);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export const invite = async () => Boolean(await send('VKWebAppShowInviteBox'));

export const wallPost = async (message, url) =>
  Boolean(await send('VKWebAppShowWallPostBox', { message, attachments: url }));

export const allowNotifications = async () => (await send('VKWebAppAllowNotifications'))?.result === true;
export const addToFavorites = async () => (await send('VKWebAppAddToFavorites'))?.result === true;
/** What VK told us at launch. */
export const notificationsOn = () => query.get('vk_are_notifications_enabled') === '1';
export const isFavorite = () => query.get('vk_is_favorite') === '1';

/** The player picks friends; only their ids come back, for the friends rating. */
export async function pickFriends() {
  const res = await send('VKWebAppGetFriends', { multi: true });
  return res?.users?.map((u) => String(u.id)) ?? null;
}

export function haptic(style = 'light') {
  if (inVk) send('VKWebAppTapticImpactOccurred', { style });
  else if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(style === 'light' ? 8 : 24);
}

export async function rewardedAd() {
  const res = await send('VKWebAppShowNativeAds', { ad_format: 'reward' });
  return res?.result === true;
}

export const interstitialAd = () => send('VKWebAppShowNativeAds', { ad_format: 'interstitial' });

export const order = async (item) => Boolean(await send('VKWebAppShowOrderBox', { type: 'item', item }));
