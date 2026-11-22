// Uji: runMigrations() harus membuat tabel verification/custom_meals/
// trainer_invites + kolom makro meal_items di DB yang belum lengkap.
require('dotenv').config();
const runMigrations = require('../src/config/migrate');
const db = require('../src/config/database');

(async () => {
  console.log('[test] DB_NAME =', process.env.DB_NAME);
  await runMigrations();

  const [t] = await db.query(
    "SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY 1",
    [process.env.DB_NAME]
  );
  console.log('[test] TABLES:', t.map((r) => r.TABLE_NAME).join(', '));

  const [c] = await db.query(
    "SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'meal_items' ORDER BY ORDINAL_POSITION",
    [process.env.DB_NAME]
  );
  console.log('[test] meal_items cols:', c.map((r) => r.COLUMN_NAME).join(', '));

  const expectTables = ['verification', 'custom_meals', 'trainer_invites'];
  const got = t.map((r) => r.TABLE_NAME);
  const missing = expectTables.filter((x) => !got.includes(x));
  const cols = c.map((r) => r.COLUMN_NAME);
  const missingCols = ['protein', 'carbs', 'fats'].filter((x) => !cols.includes(x));

  if (missing.length || missingCols.length) {
    console.log('[test] RESULT: FAIL');
    if (missing.length) console.log('[test]   tabel hilang:', missing.join(', '));
    if (missingCols.length) console.log('[test]   kolom hilang:', missingCols.join(', '));
    process.exit(1);
  }
  console.log('[test] RESULT: PASS');
  process.exit(0);
})().catch((e) => {
  console.error('[test] FAIL:', e.message);
  process.exit(1);
});
