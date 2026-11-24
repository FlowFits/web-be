// E2E: /client-preferences (Step 2 & 3 onboarding) + health_profiles.bmi.
// Mengirim payload dengan label persis seperti UI mobile, lalu memastikan
// tersimpan sebagai enum di DB.
require('dotenv').config();
const http = require('http');
const app = require('../src/app');
const db = require('../src/config/database');

let passed = 0;
let failed = 0;
function assert(cond, name, details = '') {
  if (cond) {
    console.log(`  [PASS] ${name}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${name}${details ? ' (' + details + ')' : ''}`);
    failed++;
  }
}

async function run() {
  await app.migrationsReady.catch(() => {});
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const stamp = Date.now();
  const email = `prefs-e2e-${stamp}@flowfits.test`;

  const call = (method, path, body, token) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

  try {
    console.log('\n=== 0. Siapkan user CLIENT ===');
    const reg = await call('POST', '/api/v1/auth/register', {
      email,
      password: 'password123',
      fullName: 'E2E Prefs',
      role: 'CLIENT',
    });
    assert(reg.status === 201, `register 201 (dapat ${reg.status})`);
    const login = await call('POST', '/api/v1/auth/login', { email, password: 'password123' });
    const token = login.json?.data?.token;
    const userId = login.json?.data?.user?.id;
    assert(Boolean(token && userId), 'token & userId diterima');

    console.log('\n=== 1. Health profile + bmi ===');
    const hp = await call('POST', '/api/v1/health-profile', {
      userId,
      currentWeight: 95,
      height: 170,
      goal: 'WEIGHT_LOSS',
      injuries: [],
      allergies: [],
      age: 30,
      gender: 'Male',
      activityLevel: 'Sedentary',
      experienceLevel: 'Beginner',
      bmi: 32.9,
    }, token);
    assert(hp.status === 201, `POST health-profile 201 (dapat ${hp.status})`, JSON.stringify(hp.json));
    assert(hp.json?.data?.healthProfile?.bmi === 32.9, `bmi tersimpan 32.9 (dapat ${hp.json?.data?.healthProfile?.bmi})`);

    console.log('\n=== 2. Preferensi dengan label UI mobile ===');
    const put = await call('PUT', '/api/v1/client-preferences', {
      userId,
      dietaryPattern: 'Vegan',                    // Step 3 (setelah Halal dipisah)
      halalRequired: true,                        // Step 3 (kartu baru)
      budgetLevel: 'Sering Makan di Luar',        // Step 3
      mealFrequency: '3x Makan + 1 Snack',        // Step 3
      supplements: ['Whey Protein', 'Creatine'],  // Step 3
      equipmentAccess: 'Commercial Gym',          // Step 2
      workoutFrequency: '3 Hari / Minggu',        // Step 2
      workoutDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'], // Step 2 (hari eksplisit)
      sessionDuration: '45 Menit',                // Step 2
      workoutStyles: ['Strength Training'],       // Step 2
    }, token);
    assert(put.status === 200, `PUT 200 (dapat ${put.status})`, JSON.stringify(put.json));
    const p = put.json?.data?.preferences;
    assert(p?.dietary_pattern === 'VEGAN', `dietary_pattern VEGAN (dapat ${p?.dietary_pattern})`);
    assert(p?.halal_required === true, `halal_required true (dapat ${p?.halal_required})`);
    assert(p?.budget_level === 'HIGH', `budget_level HIGH (dapat ${p?.budget_level})`);
    assert(p?.equipment_access === 'FULL_GYM', `equipment_access FULL_GYM (dapat ${p?.equipment_access})`);
    assert(p?.workout_frequency === '3 Hari / Minggu', `workout_frequency tersimpan (dapat ${p?.workout_frequency})`);
    assert(
      JSON.stringify(p?.workoutDays) === JSON.stringify(['MONDAY', 'WEDNESDAY', 'FRIDAY']),
      `workoutDays tersimpan (dapat ${JSON.stringify(p?.workoutDays)})`
    );
    assert(
      JSON.stringify(p?.workout_days) === JSON.stringify(['MONDAY', 'WEDNESDAY', 'FRIDAY']),
      `workout_days snake_case tersimpan (dapat ${JSON.stringify(p?.workout_days)})`
    );
    assert(p?.scheduleEditAllowed === true, 'Jadwal pertama boleh diubah');
    assert(p?.session_duration === '45 Menit', `session_duration tersimpan (dapat ${p?.session_duration})`);
    assert(p?.meal_frequency === '3x Makan + 1 Snack', `meal_frequency tersimpan (dapat ${p?.meal_frequency})`);
    assert(Array.isArray(p?.supplements) && p.supplements[0] === 'Whey Protein', `supplements array (dapat ${JSON.stringify(p?.supplements)})`);
    assert(Array.isArray(p?.workout_styles) && p.workout_styles[0] === 'Strength Training', `workout_styles array (dapat ${JSON.stringify(p?.workout_styles)})`);

    console.log('\n=== 2b. Validasi & cooldown jadwal ===');
    const badDay = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutFrequency: '2 Hari / Minggu',
      workoutDays: ['MONDAY', 'FUNDAY'],
    }, token);
    assert(badDay.status === 400, `Hari invalid -> 400 (dapat ${badDay.status})`);

    const duplicateDay = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutFrequency: '2 Hari / Minggu',
      workoutDays: ['MONDAY', 'MONDAY'],
    }, token);
    assert(duplicateDay.status === 400, `Hari duplikat -> 400 (dapat ${duplicateDay.status})`);

    const tooFewDays = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutFrequency: '2 Hari / Minggu',
      workoutDays: ['MONDAY'],
    }, token);
    assert(tooFewDays.status === 400, `Kurang dari 2 hari -> 400 (dapat ${tooFewDays.status})`);

    const mismatch = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutFrequency: '2 Hari / Minggu',
      workoutDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
    }, token);
    assert(mismatch.status === 400, `Jumlah hari != frekuensi -> 400 (dapat ${mismatch.status})`);

    const firstEdit = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutFrequency: '2 Hari / Minggu',
      workoutDays: ['MONDAY', 'THURSDAY'],
    }, token);
    assert(firstEdit.status === 200, `Edit jadwal pertama 200 (dapat ${firstEdit.status})`, JSON.stringify(firstEdit.json));
    assert(firstEdit.json?.data?.preferences?.scheduleEditAllowed === false, 'Setelah edit, jadwal terkunci sementara');

    const cooldown = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutFrequency: '4 Hari / Minggu',
      workoutDays: ['MONDAY', 'TUESDAY', 'THURSDAY', 'FRIDAY'],
    }, token);
    assert(cooldown.status === 429, `Edit kedua dalam 7 hari -> 429 (dapat ${cooldown.status})`);

    const sameDaysUpdate = await call('PUT', '/api/v1/client-preferences', {
      userId,
      workoutDays: ['MONDAY', 'THURSDAY'],
      halalRequired: true,
    }, token);
    assert(sameDaysUpdate.status === 200, `Simpan jadwal yang sama tidak kena cooldown (dapat ${sameDaysUpdate.status})`);

    console.log('\n=== 3. GET kembali ===');
    const got = await call('GET', `/api/v1/client-preferences?userId=${userId}`, null, token);
    assert(got.status === 200, `GET 200 (dapat ${got.status})`);
    assert(got.json?.data?.preferences?.dietary_pattern === 'VEGAN', 'GET dietary_pattern VEGAN');
    assert(got.json?.data?.preferences?.halal_required === true, 'GET halal_required true');
    assert(
      JSON.stringify(got.json?.data?.preferences?.workoutDays) === JSON.stringify(['MONDAY', 'THURSDAY']),
      'GET workoutDays sesuai edit terakhir'
    );
    assert(got.json?.data?.preferences?.scheduleNextEditAt, 'GET scheduleNextEditAt tersedia');
    assert(got.json?.data?.preferences?.appliesToWeekStart, 'GET appliesToWeekStart tersedia');

    console.log('\n=== 4. Update sebagian: halal -> Bebas (false) ===');
    const upd = await call('PUT', '/api/v1/client-preferences', {
      userId,
      halalRequired: false,
      dietaryPattern: 'Omnivore',
    }, token);
    const u = upd.json?.data?.preferences;
    assert(upd.status === 200, `PUT 200 (dapat ${upd.status})`);
    assert(u?.halal_required === false, `halal_required false (dapat ${u?.halal_required})`);
    assert(u?.dietary_pattern === 'OMNIVORE', `dietary_pattern OMNIVORE (dapat ${u?.dietary_pattern})`);
    assert(u?.budget_level === 'HIGH', `budget tidak ikut hilang (dapat ${u?.budget_level})`);
    assert(u?.session_duration === '45 Menit', `session_duration tidak ikut hilang (dapat ${u?.session_duration})`);

    console.log('\n=== 5. Nilai sampah ditolak ===');
    const badDiet = await call('PUT', '/api/v1/client-preferences', { userId, dietaryPattern: 'Karnivora' }, token);
    assert(badDiet.status === 400, `dietaryPattern sampah -> 400 (dapat ${badDiet.status})`);
    const badBudget = await call('PUT', '/api/v1/client-preferences', { userId, budgetLevel: 'Sultan' }, token);
    assert(badBudget.status === 400, `budgetLevel sampah -> 400 (dapat ${badBudget.status})`);
    const badBmi = await call('PUT', '/api/v1/health-profile', {
      userId, currentWeight: 95, height: 170, goal: 'WEIGHT_LOSS', bmi: 500,
    }, token);
    assert(badBmi.status === 400, `bmi 500 -> 400 (dapat ${badBmi.status})`);

    console.log('\n=== 6. View RAG memuat semua kolom baru ===');
    const [view] = await db.query(
      `SELECT bmi, dietary_pattern, halal_required, meal_frequency, supplements,
              workout_frequency, workout_days, schedule_updated_at,
              session_duration, workout_styles
         FROM v_client_personalization WHERE user_id = ?`,
      [userId]
    );
    const v = view[0];
    assert(Boolean(v), 'baris view ditemukan');
    assert(Number(v?.bmi) === 32.9, `view bmi 32.9 (dapat ${v?.bmi})`);
    assert(v?.workout_frequency === '2 Hari / Minggu', `view workout_frequency (dapat ${v?.workout_frequency})`);
    assert(
      JSON.stringify(v?.workout_days) === JSON.stringify(['MONDAY', 'THURSDAY']),
      `view workout_days (dapat ${JSON.stringify(v?.workout_days)})`
    );
    assert(Boolean(v?.schedule_updated_at), 'view schedule_updated_at tersedia');
    assert(v?.session_duration === '45 Menit', `view session_duration (dapat ${v?.session_duration})`);
  } finally {
    console.log('\n=== Cleanup ===');
    try {
      const [users] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
      if (users.length) {
        await db.query('DELETE FROM users WHERE id = ?', [users[0].id]);
        console.log(`  [INFO] user ${email} dihapus`);
      }
    } catch (e) {
      console.error('  [WARN] cleanup gagal:', e.message);
    }
    server.close();
    try { await db.end(); } catch (_) {}
  }

  console.log(`\n========================================================`);
  console.log(`  HASIL E2E CLIENT PREFERENCES: ${passed} PASSED | ${failed} FAILED`);
  console.log(`========================================================`);
  process.exit(failed ? 1 : 0);
}

run().catch((e) => {
  console.error('E2E error:', e);
  process.exit(1);
});
