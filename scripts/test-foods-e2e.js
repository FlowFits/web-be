/**
 * E2E test nyata (Express in-process + MySQL) untuk:
 *   - GET /api/v1/foods?q=...
 *   - GET /api/v1/foods/:foodId?grams=...
 *   - POST /api/v1/foods/estimate (catalog match, validasi anti-abuse, non-catalog)
 *   - POST /api/v1/custom-meals (mode foodId + portionKey)
 *   - GET /api/v1/custom-meals/recent (GROUP BY MySQL nyata)
 */
require('dotenv').config();
const assert = require('assert');
const http = require('http');
const app = require('../src/app');
const runMigrations = require('../src/config/migrate');
const pool = require('../src/config/database');

let passed = 0;
let failed = 0;
let baseUrl = '';
let server = null;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
    failed++;
  }
}

async function req(method, path, { token = null, body = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

(async () => {
  const createdMealIds = [];
  let createdCacheKey = null;

  try {
    await runMigrations();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}/api/v1`;
    console.log(`[INFO] E2E Foods server di ${baseUrl}`);

    // Login pakai akun client seed (atau fallback trainer)
    let login = await req('POST', '/auth/login', {
      body: { email: 'bima@flowfits.test', password: 'password123' },
    });
    if (login.status !== 200) {
      login = await req('POST', '/auth/login', {
        body: { email: 'trainer@flowfits.test', password: 'password123' },
      });
    }
    assert.strictEqual(login.status, 200, `Login gagal: ${JSON.stringify(login.json)}`);
    const token = login.json.data.token;
    const userId = login.json.data.user.id;
    const userRole = login.json.data.user.role;
    const isClient = userRole === 'CLIENT';

    let pickedFood = null;

    await test('GET /foods?q=nasi&menuType=INDONESIA mengembalikan data nyata + portionPresets', async () => {
      const r = await req('GET', '/foods?q=nasi&menuType=INDONESIA&limit=5', { token });
      assert.strictEqual(r.status, 200);
      assert.ok(Array.isArray(r.json.data.foods));
      assert.ok(r.json.data.foods.length > 0, 'Tabel foods kosong? Pastikan foods_master.sql sudah di-import');
      assert.ok(r.json.data.pagination.total >= r.json.data.foods.length);
      pickedFood = r.json.data.foods[0];
      assert.ok(pickedFood.defaultPortion && pickedFood.portionPresets.length >= 3);
    });

    await test('GET /foods/:foodId?grams=180 menghitung field computed dari DB nyata', async () => {
      const r = await req('GET', `/foods/${pickedFood.foodId}?grams=180`, { token });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.data.food.foodId, pickedFood.foodId);
      assert.strictEqual(r.json.data.food.computed.grams, 180);
    });

    await test('POST /foods/estimate cocok ke katalog DB nyata (source: catalog)', async () => {
      const r = await req('POST', '/foods/estimate', {
        token,
        body: { query: `2 potong ${pickedFood.foodName}` },
      });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.data.estimate.source, 'catalog');
      assert.strictEqual(r.json.data.estimate.matchedFoodId, pickedFood.foodId);
      assert.ok(r.json.data.estimate.calories >= 0);
    });

    await test('POST /foods/estimate menolak input angka saja ("12345") dengan 400', async () => {
      const r = await req('POST', '/foods/estimate', {
        token,
        body: { query: '12345' },
      });
      assert.strictEqual(r.status, 400);
    });

    await test('POST /foods/estimate makanan di luar katalog (seblak ceker xyz) berjalan + tidak 500', async () => {
      const uniqueQuery = '1 mangkuk seblak ceker pedas test';
      createdCacheKey = 'seblak ceker pedas test';
      const r = await req('POST', '/foods/estimate', {
        token,
        body: { query: uniqueQuery },
      });
      assert.strictEqual(r.status, 200);
      const est = r.json.data.estimate;
      assert.ok(['ai', 'shared_cache', 'heuristic'].includes(est.source), `unexpected source: ${est.source}`);
      assert.ok(est.calories > 0);
    });

    await test('POST /custom-meals mode katalog (foodId + portionKey) menyimpan nutrisi otomatis ke DB', async () => {
      const body = {
        mealCategory: 'LUNCH',
        foodId: pickedFood.foodId,
        portionKey: pickedFood.defaultPortion.key,
        servings: 1,
      };
      if (!isClient) body.clientId = userId;
      const r = await req('POST', '/custom-meals', { token, body });
      assert.strictEqual(r.status, 201, `status ${r.status}: ${JSON.stringify(r.json)}`);
      const cm = r.json.data.customMeal;
      createdMealIds.push(cm.id);
      assert.strictEqual(cm.food_name, pickedFood.foodName);
      assert.strictEqual(cm.source, 'catalog');
      assert.strictEqual(Number(cm.portion_g), Number(pickedFood.defaultPortion.grams));
      assert.strictEqual(Number(cm.calories), pickedFood.defaultPortion.calories);
    });

    await test('GET /custom-meals/recent jalan tanpa error GROUP BY di MySQL nyata', async () => {
      const path = isClient ? '/custom-meals/recent' : `/custom-meals/recent?clientId=${userId}`;
      const r = await req('GET', path, { token });
      assert.strictEqual(r.status, 200, `status ${r.status}: ${JSON.stringify(r.json)}`);
      assert.ok(Array.isArray(r.json.data.recentMeals));
      assert.ok(r.json.data.recentMeals.some((m) => m.food_name === pickedFood.foodName));
    });
  } finally {
    for (const id of createdMealIds) {
      await pool.execute('DELETE FROM custom_meals WHERE id = ?', [id]).catch(() => {});
    }
    if (createdCacheKey) {
      await pool.execute('DELETE FROM food_estimates_cache WHERE normalized_key = ?', [createdCacheKey]).catch(() => {});
    }
    if (server) await new Promise((resolve) => server.close(resolve));
    await pool.end().catch(() => {});
  }

  console.log(`\nRESULT E2E FOODS: ${passed} PASSED | ${failed} FAILED`);
  process.exit(failed > 0 ? 1 : 0);
})();
