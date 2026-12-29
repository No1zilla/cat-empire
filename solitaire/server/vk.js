// VK signatures. Secrets come from the environment only.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** Launch parameters: HMAC-SHA256 over the sorted vk_* pairs, base64url. */
export function verifyLaunch(query, secret, now = Date.now()) {
  const params = new URLSearchParams(query);
  const sign = params.get('sign');
  if (!secret || !sign) return null;
  const data = [...params]
    .filter(([k]) => k.startsWith('vk_'))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');
  const expected = createHmac('sha256', secret).update(data).digest('base64url');
  if (!same(expected, sign)) return null;
  // A captured launch string must not work forever.
  const issued = Number(params.get('vk_ts'));
  if (issued && now / 1000 - issued > 48 * 3600) return null;
  const user = params.get('vk_user_id');
  return /^\d{1,15}$/.test(user ?? '') ? user : null;
}

/** Payment notifications: md5 of the sorted key=value pairs with the secret appended. */
export function verifyPayment(params, secret) {
  if (!secret || !params.sig) return false;
  const data = Object.keys(params)
    .filter((k) => k !== 'sig')
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('');
  return same(createHash('md5').update(data + secret).digest('hex'), String(params.sig));
}
