import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import userRouter from './routes/user.js';
import leaderboardRouter from './routes/leaderboard.js';
import eventsRouter from './routes/events.js';
import analyticsRouter from './routes/analytics.js';
import adminRouter from './routes/admin.js';
import paymentsRouter, {
  replyVkPayment,
  isVkPaymentPayload,
  coerceVkPaymentContentType
} from './routes/payments.js';
import { fetchGithubPages, shouldProxyToPages } from './pagesProxy.js';
import { isSignatureEnforced } from './middleware/vkAuth.js';
import starsRouter from './routes/stars.js';
import referralRouter from './routes/referral.js';
import socialRouter from './routes/social.js';
import subscriptionRouter from './routes/subscription.js';
import durakRouter from './routes/durak.js';
import klondikeRouter from './routes/klondike.js';
import pool from './db.js';
import { createSocialRepo } from './services/socialRepo.js';
import { sendReminders } from './services/reminders.js';
import { isTelegramAuthEnforced, telegramBotToken } from './middleware/playerAuth.js';
import { ensureTelegramWebhook, ensureMenuButton } from './services/telegramSetup.js';

// Загрузка переменных окружения
dotenv.config();

/** Состояние привязки вебхука Telegram; заполняется на старте, видно в /api/health. */
let webhookState = { status: 'pending' };

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Поддержка сериализации BigInt в JSON
BigInt.prototype.toJSON = function () {
  return this.toString();
};

const app = express();
// Railway использует динамический PORT — обязательно читаем из env
const PORT = process.env.PORT || 3001;

// Настройка middleware
app.use(cors());
app.use(coerceVkPaymentContentType);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Статический админский дашборд (TASK-070)
app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'public/admin/index.html'));
});
app.use('/admin', express.static(path.join(__dirname, 'public/admin')));

// Базовый роут проверки работы бэкенда
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    serverTime: new Date().toISOString(),
    vkSignature: isSignatureEnforced() ? 'enforced' : 'disabled_no_secret',
    telegramSignature: isTelegramAuthEnforced() ? 'enforced' : 'disabled_no_token',
    telegramWebhook: webhookState
  });
});

async function proxyGithubPages(req, res) {
  try {
    const q = req.url && req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
    const { status, contentType, body } = await fetchGithubPages(req.path, q);
    res.set('Content-Type', contentType);
    res.set('Cache-Control', 'public, max-age=60');
    return res.status(status).end(body);
  } catch (error) {
    console.warn('GitHub Pages proxy failed:', error && error.message);
    res.status(502);
    res.set('Content-Type', 'text/html; charset=utf-8');
    return res.end(
      '<!DOCTYPE html><html><body style="margin:0;background:#0d0a1c;color:#FFD15C;font-family:sans-serif;padding:48px">Игра не загрузилась. Обнови страницу.</body></html>'
    );
  }
}

// VK Payments: кабинет часто вставляет домен без /api/payments/vk — HTML 404 ломает get_item.
app.post('/', replyVkPayment);
app.get('/', (req, res) => {
  if (isVkPaymentPayload(req)) return replyVkPayment(req, res);
  return proxyGithubPages(req, res);
});

// Подключение основных маршрутов API
app.use('/api/user', userRouter);
app.use('/api/leaderboard', leaderboardRouter);
// Маячок при закрытии игры приходит как text/plain, разбирает его сам роут.
app.use('/api/events', express.text({ type: 'text/plain' }), eventsRouter);
app.use('/api/analytics', analyticsRouter);
app.use('/api/admin', adminRouter);
app.use('/api/payments', paymentsRouter);
// TASK-114: Stars. /invoice выдаёт ссылку на оплату, /webhook принимает апдейты бота —
// именно он, а не клиент, начисляет купленные рубины.
app.use('/api/stars', starsRouter);
app.use('/api/telegram', starsRouter);
// TASK-115: приглашения друзей — единственный бесплатный канал роста в Telegram.
app.use('/api/referral', referralRouter);
// Турнир недели, прайды, подарки.
app.use('/api/social', socialRouter);
// Состояние подписки VK: уведомления о ней приходят в тот же адрес, что и покупки.
app.use('/api/subscription', subscriptionRouter);
// Дурак вдвоём: сервер тасует и судит.
app.use('/api/durak', durakRouter);
// Гонка косынки вдвоём: сервер сдаёт один расклад и судит по ходам.
app.use('/api/klondike', klondikeRouter);

app.use((req, res, next) => {
  if (!shouldProxyToPages(req)) return next();
  return proxyGithubPages(req, res);
});

app.use((req, res) => {
  res.status(404).json({
    error: { error_code: 11, error_msg: 'Not found' },
    payments: '/api/payments/vk'
  });
});

// Запуск сервера — слушаем на 0.0.0.0 для Railway (v1.1.0 - Analytics & Admin Dashboard)
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Сервер «Империя Котиков» v1.1.0 запущен на порту ${PORT}`);

  if (process.env.VK_SERVICE_KEY && process.env.DATABASE_URL) {
    const repo = createSocialRepo(pool);
    setInterval(() => {
      sendReminders(repo, { key: process.env.VK_SERVICE_KEY })
        .then((n) => { if (n) console.log(`🔔 Напоминаний отправлено: ${n}`); })
        .catch((e) => console.warn('Напоминания не ушли:', e.message));
    }, 60 * 60 * 1000);
  }

  // TASK-116: вебхук привязывает сам сервер — токен уже у него, и никому не нужно
  // подставлять секрет руками. Идемпотентно: трогаем настройку, только если адрес
  // отличается. Состояние уезжает в /api/health, иначе проверить привязку можно
  // было бы только имея токен на руках.
  ensureTelegramWebhook({
    token: telegramBotToken(),
    url: process.env.WEBHOOK_URL || '',
    secret: process.env.TELEGRAM_WEBHOOK_SECRET || ''
  })
    .then((result) => {
      webhookState = result;
      if (result.status === 'updated') console.log(`🔗 Вебхук Telegram привязан: ${result.url}`);
      else if (result.status === 'already_set') console.log('🔗 Вебхук Telegram уже привязан');
      else console.warn('🔗 Вебхук Telegram не привязан:', result.status, result.error || '');
      if (result.error) {
        console.warn(`⚠️ Telegram сообщает об ошибке доставки: ${result.error}`);
      }
      return ensureMenuButton({
        token: telegramBotToken(),
        miniAppUrl: process.env.MINI_APP_URL || ''
      });
    })
    .then((menu) => {
      if (menu && menu.status === 'set') console.log('🔘 Кнопка меню ведёт в Mini App');
    })
    .catch((e) => {
      webhookState = { status: 'failed', error: String((e && e.message) || e) };
      console.error('Не удалось настроить вебхук:', e);
    });
});
