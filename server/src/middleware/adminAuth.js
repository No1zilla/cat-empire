import crypto from 'node:crypto';

const digest = (value) => crypto.createHash('sha256').update(String(value)).digest();

/**
 * Вход в админку только по ADMIN_TOKEN из окружения. Запасного пароля нет намеренно:
 * репозиторий открытый. Переменная не задана — админка закрыта для всех.
 */
export function adminAuth(req, res, next) {
  const expected = String(process.env.ADMIN_TOKEN || '').trim();
  if (!expected) return res.status(503).json({ error: 'ADMIN_TOKEN is not set' });

  const header = String(req.headers.authorization || '');
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token && crypto.timingSafeEqual(digest(token), digest(expected))) return next();
  return res.status(401).json({ error: 'Unauthorized: Invalid Admin Token' });
}

export default adminAuth;
