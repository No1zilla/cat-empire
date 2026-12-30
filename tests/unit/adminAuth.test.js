import assert from 'node:assert';
import fs from 'node:fs';
import { adminAuth } from '../../server/src/middleware/adminAuth.js';

export function runAdminAuthTests() {
  console.log('🧪 Тестирование входа в админку...');
  const saved = process.env.ADMIN_TOKEN;
  const call = (authorization, query = {}) => {
    let code = 0;
    const res = { status(c) { code = c; return this; }, json() { return this; } };
    adminAuth({ headers: authorization ? { authorization } : {}, query }, res, () => { code = 200; });
    return code;
  };
  try {
    delete process.env.ADMIN_TOKEN;
    assert.strictEqual(call('Bearer undefined'), 503, 'Без переменной админка закрыта');
    assert.strictEqual(call('Bearer '), 503);
    process.env.ADMIN_TOKEN = 'right';
    assert.strictEqual(call('Bearer right'), 200);
    assert.strictEqual(call('Bearer wrong'), 401);
    assert.strictEqual(call(''), 401);
    assert.strictEqual(call('', { token: 'right' }), 401, 'Пароль в адресе попадает в журналы: не принимаем');
  } finally {
    if (saved === undefined) delete process.env.ADMIN_TOKEN; else process.env.ADMIN_TOKEN = saved;
  }
  const root = new URL('../../server/src/', import.meta.url);
  for (const file of ['routes/admin.js', 'middleware/adminAuth.js', 'public/admin/index.html']) {
    assert.ok(!/admin_secret|ADMIN_TOKEN\s*(\|\||\?\?)\s*'[^']/.test(fs.readFileSync(new URL(file, root), 'utf8')), `${file}: пароль в коде`);
  }
  console.log('  ✅ Пароля в коде нет, без переменной вход закрыт');
}
