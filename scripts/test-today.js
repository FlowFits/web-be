require('dotenv').config();
const http = require('http');
const app = require('../src/app');

async function run() {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log(`Test server running at ${baseUrl}`);

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, extraInfo = '') {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName} ${extraInfo}`);
      failed++;
    }
  }

  try {
    // 1. Login sebagai Bima (Client)
    console.log('\n1. Testing Login Bima (Client)...');
    const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bima@flowfits.test', password: 'password123' }),
    });
    const loginJson = await loginRes.json();
    assert(loginRes.status === 200, 'Login status 200');
    assert(Boolean(loginJson.data && loginJson.data.token), 'Token diterima');
    const bimaToken = loginJson.data.token;
    const bimaId = loginJson.data.user.id;

    // 2. GET /today tanpa query params (harus default ke bimaId dan hari ini)
    console.log('\n2. Testing GET /api/v1/today (default params)...');
    const todayRes = await fetch(`${baseUrl}/api/v1/today`, {
      headers: { Authorization: `Bearer ${bimaToken}` },
    });
    const todayJson = await todayRes.json();
    assert(todayRes.status === 200, 'Status 200 OK');
    assert(todayJson.status === 'success', 'Envelope status success');
    assert(todayJson.data && todayJson.data.user && todayJson.data.user.id === bimaId, 'User ID matches Bima');
    assert(Boolean(todayJson.data.dailyLog && todayJson.data.dailyLog.id), 'Daily log terinisialisasi dengan ID');

    // 3. GET /today dengan date spesifik
    console.log('\n3. Testing GET /api/v1/today?clientId=&date=2026-11-01...');
    const dateRes = await fetch(`${baseUrl}/api/v1/today?clientId=${bimaId}&date=2026-11-01`, {
      headers: { Authorization: `Bearer ${bimaToken}` },
    });
    const dateJson = await dateRes.json();
    assert(dateRes.status === 200, 'Status 200 OK');
    assert(dateJson.data.date === '2026-11-01', 'Tanggal sesuai');
    assert(Boolean(dateJson.data.weeklySummary && dateJson.data.weeklySummary.id), 'Weekly summary ada');
    if (dateJson.data.workout) {
      assert(dateJson.data.workout.day === 'SUNDAY', 'Workout day adalah SUNDAY');
      assert(Array.isArray(dateJson.data.workout.items), 'Workout items berupa array');
      assert(typeof dateJson.data.workout.percentage === 'number', 'Workout percentage adalah angka');
    }
    if (dateJson.data.meal) {
      assert(dateJson.data.meal.day === 'SUNDAY', 'Meal day adalah SUNDAY');
      assert(Array.isArray(dateJson.data.meal.items), 'Meal items berupa array');
      assert(typeof dateJson.data.meal.percentage === 'number', 'Meal percentage adalah angka');
    }

    // 4. Login Trainer & akses today Bima
    console.log('\n4. Testing Trainer akses Today Bima...');
    const trainerLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'trainer@flowfits.test', password: 'password123' }),
    });
    const trainerJson = await trainerLoginRes.json();
    const trainerToken = trainerJson.data.token;

    const trainerAccessRes = await fetch(`${baseUrl}/api/v1/today?clientId=${bimaId}`, {
      headers: { Authorization: `Bearer ${trainerToken}` },
    });
    const trainerAccessJson = await trainerAccessRes.json();
    assert(trainerAccessRes.status === 200, 'Trainer berhasil akses data Bima (200 OK)');
    assert(trainerAccessJson.data.user.id === bimaId, 'Data yang diambil adalah milik Bima');

    // 5. Client Tren coba akses Bima (Harus 403)
    console.log('\n5. Testing Client lain (Tren) coba akses data Bima...');
    const trenLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tren@flowfits.test', password: 'password123' }),
    });
    const trenJson = await trenLoginRes.json();
    const trenToken = trenJson.data.token;

    const forbiddenRes = await fetch(`${baseUrl}/api/v1/today?clientId=${bimaId}`, {
      headers: { Authorization: `Bearer ${trenToken}` },
    });
    assert(forbiddenRes.status === 403, 'Akses cross-client ditolak (403 Forbidden)');

    // 6. Validasi format date tidak valid (Harus 400)
    console.log('\n6. Testing validasi format tanggal...');
    const invalidDateRes = await fetch(`${baseUrl}/api/v1/today?date=invalid-date-format`, {
      headers: { Authorization: `Bearer ${bimaToken}` },
    });
    assert(invalidDateRes.status === 400, 'Format tanggal salah menghasilkan 400 Bad Request');

    console.log(`\n========================================`);
    console.log(`Hasil Uji: ${passed} Passed, ${failed} Failed`);
    console.log(`========================================\n`);

  } catch (err) {
    console.error('Error saat menjalankan test:', err);
    failed++;
  } finally {
    server.close();
    process.exit(failed > 0 ? 1 : 0);
  }
}

run();

