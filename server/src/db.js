import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

// Railway автоматически задаёт DATABASE_URL
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway')
    ? { rejectUnauthorized: false }
    : false
});

// Создание таблицы при первом запуске
async function initDB() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id                TEXT PRIMARY KEY,
      vk_id             TEXT UNIQUE NOT NULL,
      first_name        TEXT DEFAULT '',
      last_name         TEXT DEFAULT '',
      avatar            TEXT DEFAULT '',
      coins             FLOAT DEFAULT 100,
      gems              INTEGER DEFAULT 10,
      max_cat_level     INTEGER DEFAULT 1,
      total_cats_bought INTEGER DEFAULT 0,
      total_cats_created INTEGER DEFAULT 0,
      total_merges      INTEGER DEFAULT 0,
      grid_state        TEXT DEFAULT '[]',
      last_offline_check BIGINT DEFAULT EXTRACT(EPOCH FROM NOW()),
      created_at        BIGINT DEFAULT EXTRACT(EPOCH FROM NOW())
    )
  `);

  // Авто-миграция для существующих БД
  try {
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS total_cats_bought INTEGER DEFAULT 0;');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS total_cats_created INTEGER DEFAULT 0;');
    await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS total_merges INTEGER DEFAULT 0;');
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS last_name TEXT DEFAULT '';");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT DEFAULT '';");
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS first_name TEXT DEFAULT '';");
    // TASK-113: разрез метрик по платформам. Ключ игрока по-прежнему живёт в vk_id
    // (у Telegram он с приставкой tg:), а эта колонка нужна, чтобы считать VK и
    // Telegram по отдельности без LIKE-запросов по ключу.
    await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS platform VARCHAR(16) DEFAULT 'vk';");
  } catch (e) {
    // игнорируем если колонка уже существует
  }

  // TASK-115: связь «кто кого привёл». Первичный ключ по приглашённому — это и есть
  // защита от повторного начисления: гонка двух запросов проиграет базе, а не коду.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS referrals (
      invitee_key TEXT PRIMARY KEY,
      referrer_key TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_key);
  `);

  // Турнир недели, прайды и подарки.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS weekly_scores (
      week       INTEGER NOT NULL,
      user_key   TEXT NOT NULL,
      score      INTEGER NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (week, user_key)
    );
    CREATE INDEX IF NOT EXISTS idx_weekly_scores_rank ON weekly_scores(week, score DESC);
    CREATE TABLE IF NOT EXISTS prides (
      id         SERIAL PRIMARY KEY,
      name       TEXT UNIQUE NOT NULL,
      emblem     INTEGER NOT NULL DEFAULT 0,
      owner_key  TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS pride_members (
      user_key  TEXT PRIMARY KEY,
      pride_id  INTEGER NOT NULL REFERENCES prides(id) ON DELETE CASCADE,
      joined_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_pride_members_pride ON pride_members(pride_id);
    CREATE TABLE IF NOT EXISTS pride_gifts (
      from_key TEXT NOT NULL,
      to_key   TEXT NOT NULL,
      day      TEXT NOT NULL,
      claimed  BOOLEAN NOT NULL DEFAULT FALSE,
      PRIMARY KEY (from_key, to_key, day)
    );
    CREATE INDEX IF NOT EXISTS idx_pride_gifts_to ON pride_gifts(to_key) WHERE NOT claimed;
    CREATE TABLE IF NOT EXISTS pride_messages (
      id         BIGSERIAL PRIMARY KEY,
      pride_id   INTEGER NOT NULL REFERENCES prides(id) ON DELETE CASCADE,
      user_key   TEXT NOT NULL,
      phrase     INTEGER NOT NULL,
      created_at BIGINT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_pride_messages_pride ON pride_messages(pride_id, id DESC);
    CREATE INDEX IF NOT EXISTS idx_pride_messages_user ON pride_messages(user_key);
    CREATE TABLE IF NOT EXISTS reminders (
      user_key   TEXT PRIMARY KEY,
      enabled    BOOLEAN NOT NULL DEFAULT FALSE,
      seen_at    BIGINT NOT NULL DEFAULT 0,
      sent_at    BIGINT NOT NULL DEFAULT 0,
      unanswered INTEGER NOT NULL DEFAULT 0,
      total      INTEGER NOT NULL DEFAULT 0
    );
    ALTER TABLE reminders ADD COLUMN IF NOT EXISTS piggy_full BOOLEAN NOT NULL DEFAULT FALSE;
    ALTER TABLE reminders ADD COLUMN IF NOT EXISTS offline_hours INTEGER NOT NULL DEFAULT 8;
    CREATE TABLE IF NOT EXISTS tournament_claims (
      week     INTEGER NOT NULL,
      user_key TEXT NOT NULL,
      PRIMARY KEY (week, user_key)
    );
  `);

  // Подписки VK. Пишутся уведомлением об оплате, читаются игрой (routes/subscription.js).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS vk_subscriptions (
      subscription_id BIGINT NOT NULL,
      test            BOOLEAN NOT NULL DEFAULT FALSE,
      user_key        TEXT NOT NULL,
      item_id         TEXT NOT NULL,
      status          TEXT NOT NULL,
      pending_cancel  BOOLEAN NOT NULL DEFAULT FALSE,
      next_bill_time  BIGINT NOT NULL DEFAULT 0,
      price           INTEGER NOT NULL DEFAULT 0,
      cancel_reason   TEXT NOT NULL DEFAULT '',
      updated_at      TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (subscription_id, test)
    );
    CREATE INDEX IF NOT EXISTS idx_vk_subscriptions_user ON vk_subscriptions(user_key);
  `);

  // Турнир косынки: отдельно от турнира слияний.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS klondike_scores (
      week       INTEGER NOT NULL,
      user_key   TEXT NOT NULL,
      score      INTEGER NOT NULL DEFAULT 0,
      paid_at    BIGINT NOT NULL DEFAULT 0,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      PRIMARY KEY (week, user_key)
    );
    CREATE INDEX IF NOT EXISTS idx_klondike_scores_rank ON klondike_scores(week, score DESC);
    CREATE TABLE IF NOT EXISTS klondike_claims (
      week     INTEGER NOT NULL,
      user_key TEXT NOT NULL,
      PRIMARY KEY (week, user_key)
    );
  `);

  // Таблица аналитических событий (TASK-066)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS analytics_events (
      id         BIGSERIAL PRIMARY KEY,
      event      VARCHAR(64) NOT NULL,
      user_id    VARCHAR(64),
      session_id VARCHAR(64),
      platform   VARCHAR(16),
      props      JSONB,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
    CREATE INDEX IF NOT EXISTS idx_analytics_event ON analytics_events(event);
    CREATE INDEX IF NOT EXISTS idx_analytics_user ON analytics_events(user_id);
    CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at);
  `);

  // Дедупликация событий: доставка «хотя бы раз» (sendBeacon на pagehide + повтор
  // flush при неудачном ответе) слала один и тот же батч дважды и раздувала метрики.
  // Индекс частичный: у старых клиентов event_id = NULL, они пишутся как раньше.
  try {
    await pool.query('ALTER TABLE analytics_events ADD COLUMN IF NOT EXISTS event_id VARCHAR(64);');
    await pool.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_analytics_event_id
      ON analytics_events(event_id) WHERE event_id IS NOT NULL;
    `);
  } catch (e) {
    console.warn('⚠️ Миграция event_id пропущена:', e.message);
  }

  // Таблица сессий пользователей для Retention (TASK-067)
  await pool.query(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      id            BIGSERIAL PRIMARY KEY,
      user_id       VARCHAR(64) NOT NULL UNIQUE,
      first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      session_count INTEGER DEFAULT 1,
      d1_returned   BOOLEAN DEFAULT FALSE,
      d7_returned   BOOLEAN DEFAULT FALSE,
      d30_returned  BOOLEAN DEFAULT FALSE
    );
    CREATE INDEX IF NOT EXISTS idx_user_sessions_user ON user_sessions(user_id);
  `);

  console.log('✅ PostgreSQL подключён, таблицы users, analytics_events и user_sessions готовы');
}

// Пробуем подключиться с повторами (PostgreSQL может стартовать позже)
async function connectWithRetry(retries = 10, delay = 3000) {
  if (!process.env.DATABASE_URL) {
    console.log('ℹ️ DATABASE_URL не задан. Сервер работает в автономном режиме без БД.');
    return;
  }
  for (let i = 0; i < retries; i++) {
    try {
      await initDB();
      return;
    } catch (err) {
      console.error(`❌ Ошибка подключения к БД (попытка ${i + 1}/${retries}):`, err.message);
      if (i < retries - 1) await new Promise(r => setTimeout(r, delay));
    }
  }
  console.error('❌ Не удалось подключиться к PostgreSQL после всех попыток');
}

connectWithRetry();

export default pool;
