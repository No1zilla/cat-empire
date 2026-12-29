// Start the server. In production set VK_APP_SECRET and DB_PATH (on a persistent volume).
import { createApp } from './app.js';

const secret = process.env.VK_APP_SECRET ?? '';
const production = process.env.NODE_ENV === 'production';
if (production && !secret) {
  console.error('VK_APP_SECRET is required in production');
  process.exit(1);
}

const port = Number(process.env.PORT ?? 5181);
const app = createApp({
  database: process.env.DB_PATH ?? new URL('./local.sqlite', import.meta.url).pathname,
  secret,
  // Unsigned guests exist only for local development.
  allowGuests: !secret && !production
});
app.listen(port, () => console.log(`solitaire api on :${port}${secret ? '' : ' (guest mode, local only)'}`));

// Reminders need the app's service key; without it nothing is sent.
const key = process.env.VK_SERVICE_KEY;
if (key) {
  const method = process.env.VK_NOTIFY_METHOD || undefined;
  setInterval(() => app.remind({ key, method }).catch((e) => console.error('reminders:', e.message)), 3600000);
}
