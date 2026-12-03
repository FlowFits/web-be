require('dotenv').config();
// Smoke test memakai debugOtp, jadi paksa mode console.
process.env.OTP_MODE = 'console';
const http = require('http');

let app;
try {
  app = require('../src/app');
} catch (e) {
  // app will be loaded if in-process server is needed
}

async function isServerRunning(url) {
  try {
    const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function run() {
  console.log('========================================================');
  console.log('  FlowFits Backend Smoke Test Suite (scripts/smoke.js)  ');
  console.log('========================================================\n');

  let baseUrl = process.env.API_URL || 'http://127.0.0.1:5000';
  let serverInstance = null;

  const running = await isServerRunning(baseUrl);
  if (running) {
    console.log(`[INFO] Server aktif terdeteksi di: ${baseUrl}\n`);
  } else {
    console.log(`[INFO] Tidak ada server di ${baseUrl}. Menyalakan server in-process...`);
    if (!app) app = require('../src/app');
    // Tunggu auto-migration selesai sebelum melayani request.
    if (app.migrationsReady) {
      await app.migrationsReady.catch(() => {});
      console.log(`[INFO] Auto-migration selesai.`);
    }
    serverInstance = http.createServer(app);
    await new Promise((resolve) => serverInstance.listen(0, '127.0.0.1', resolve));
    const port = serverInstance.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
    console.log(`[INFO] Server in-process siap di: ${baseUrl}\n`);
  }

  let passed = 0;
  let failed = 0;

  function assert(condition, testName, details = '') {
    if (condition) {
      console.log(`  [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${testName} ${details ? '(' + details + ')' : ''}`);
      failed++;
    }
  }

  try {
    // ==========================================================
    // 1. AUTH / LOGIN
    // ==========================================================
    console.log('Phase 1: Autentikasi (/api/v1/auth/login)');

    // 1.1 Login Trainer
    const trainerLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'trainer@flowfits.test', password: 'password123' }),
    });
    const trainerLogin = await trainerLoginRes.json();
    assert(trainerLoginRes.status === 200, 'Login Trainer status 200');
    assert(Boolean(trainerLogin.data && trainerLogin.data.token), 'Token Trainer diterima');
    assert(trainerLogin.data?.user?.role === 'TRAINER', 'Role Trainer adalah TRAINER');
    const trainerToken = trainerLogin.data?.token;

    // 1.2 Login Client
    const clientLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bima@flowfits.test', password: 'password123' }),
    });
    const clientLogin = await clientLoginRes.json();
    assert(clientLoginRes.status === 200, 'Login Client (Bima) status 200');
    assert(Boolean(clientLogin.data && clientLogin.data.token), 'Token Client diterima');
    assert(clientLogin.data?.user?.role === 'CLIENT', 'Role Client adalah CLIENT');
    const clientToken = clientLogin.data?.token;
    const clientId = clientLogin.data?.user?.id;

    // 1.3 Login Gagal (Invalid Password)
    const failLoginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bima@flowfits.test', password: 'wrongpassword' }),
    });
    assert(failLoginRes.status === 401, 'Login password salah ditolak (401 Unauthorized)');

    // ==========================================================
    // 2. USER PROFILE (/api/v1/auth/me)
    // ==========================================================
    console.log('\nPhase 2: Verifikasi Identitas (/api/v1/auth/me)');

    // 2.1 Get Trainer Profile
    const meTrainerRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${trainerToken}` },
    });
    const meTrainer = await meTrainerRes.json();
    assert(meTrainerRes.status === 200, 'GET /auth/me Trainer status 200');
    assert(meTrainer.data?.user?.email === 'trainer@flowfits.test', 'Email Trainer cocok');
    assert(meTrainer.data?.user?.role === 'TRAINER', 'Role Trainer cocok');

    // 2.2 Get Client Profile
    const meClientRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    const meClient = await meClientRes.json();
    assert(meClientRes.status === 200, 'GET /auth/me Client status 200');
    assert(meClient.data?.user?.email === 'bima@flowfits.test', 'Email Client cocok');
    assert(meClient.data?.user?.role === 'CLIENT', 'Role Client cocok');

    // 2.3 Unauthenticated Request (Missing Header)
    const noAuthRes = await fetch(`${baseUrl}/api/v1/auth/me`);
    assert(noAuthRes.status === 401, 'Request tanpa token menghasilkan 401');

    // 2.4 Malformed Token
    const badTokenRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Authorization: 'Bearer token_ngawur_12345' },
    });
    assert(badTokenRes.status === 401, 'Request dengan token palsu menghasilkan 401');

    // ==========================================================
    // 3. TRAINER CLIENTS (/api/v1/trainer/clients)
    // ==========================================================
    console.log('\nPhase 3: Relasi Trainer-Client (/api/v1/trainer/clients)');

    // 3.1 Trainer melihat daftar klien binaannya
    const clientsRes = await fetch(`${baseUrl}/api/v1/trainer/clients`, {
      headers: { Authorization: `Bearer ${trainerToken}` },
    });
    const clientsData = await clientsRes.json();
    assert(clientsRes.status === 200, 'Trainer berhasil ambil daftar klien (200 OK)');
    assert(Array.isArray(clientsData.data?.clients), 'Balikan clients berbentuk array');
    assert(clientsData.data?.clients?.length >= 3, 'Trainer memiliki minimal 3 klien seed');

    const bimaInList = clientsData.data?.clients?.find((c) => c.client_id === clientId);
    assert(Boolean(bimaInList), 'Klien Bima ditemukan dalam daftar klien trainer');
    assert(Boolean(bimaInList?.stats && typeof bimaInList.stats.completionRate === 'number'), 'Statistik kepatuhan klien terhitung');

    // 3.2 Client mencoba akses route trainer (Harus 403)
    const clientBlockedRes = await fetch(`${baseUrl}/api/v1/trainer/clients`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    assert(clientBlockedRes.status === 403, 'Client diblokir dari route trainer (403 Forbidden)');

    // ==========================================================
    // 4. DAILY LOGS (/api/v1/daily-logs)
    // ==========================================================
    console.log('\nPhase 4: Pencatatan Log Harian (/api/v1/daily-logs)');

    // 4.1 Ambil riwayat log 7 hari
    const logsRes = await fetch(`${baseUrl}/api/v1/daily-logs?clientId=${clientId}&days=7`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    const logsData = await logsRes.json();
    assert(logsRes.status === 200, 'Ambil log 7 hari berhasil (200 OK)');
    assert(Array.isArray(logsData.data?.dailyLogs), 'Balikan dailyLogs berbentuk array');
    assert(logsData.data?.dailyLogs?.length > 0, 'Terdapat riwayat daily log pada seed');

    // 4.2 Upsert daily log
    const todayDate = new Date().toISOString().slice(0, 10);
    const upsertRes = await fetch(`${baseUrl}/api/v1/daily-logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientToken}`,
      },
      body: JSON.stringify({
        clientId,
        logDate: todayDate,
        loggedWeight: 78.6,
        stepCount: 8900,
        notes: 'Smoke test automated check',
      }),
    });
    const upsertData = await upsertRes.json();
    assert(upsertRes.status === 201, 'Upsert daily log berhasil (201 Created)');
    const dailyLogId = upsertData.data?.dailyLog?.id;
    assert(Boolean(dailyLogId), 'Daily log ID valid dihasilkan');

    // 4.3 Ambil item latihan & makanan untuk pengujian checklist via /today
    const todayQueryRes = await fetch(`${baseUrl}/api/v1/today?clientId=${clientId}&date=${todayDate}`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    const todayQuery = await todayQueryRes.json();
    const workoutItem = todayQuery.data?.workout?.items?.[0];
    const mealItem = todayQuery.data?.meal?.items?.[0];

    // 4.4 Toggle checklist workout item
    if (workoutItem) {
      const toggleWkRes = await fetch(`${baseUrl}/api/v1/daily-logs/workout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientToken}`,
        },
        body: JSON.stringify({
          dailyLogId,
          workoutItemId: workoutItem.id,
          isCompleted: true,
        }),
      });
      const toggleWk = await toggleWkRes.json();
      assert(toggleWkRes.status === 201, 'Checklist workout berhasil dicatat (201 Created)');
      assert(toggleWk.data?.log?.is_completed === true, 'Status workout log is_completed bernilai true');
    }

    // 4.5 Toggle checklist meal item
    if (mealItem) {
      const toggleMlRes = await fetch(`${baseUrl}/api/v1/daily-logs/meal`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${clientToken}`,
        },
        body: JSON.stringify({
          dailyLogId,
          mealItemId: mealItem.id,
          isCompleted: true,
        }),
      });
      const toggleMl = await toggleMlRes.json();
      assert(toggleMlRes.status === 201, 'Checklist meal berhasil dicatat (201 Created)');
      assert(toggleMl.data?.log?.is_completed === true, 'Status meal log is_completed bernilai true');
    }

    // 4.6 Trainer mengakses daily log klien binaannya
    const trainerClientLogRes = await fetch(`${baseUrl}/api/v1/daily-logs?clientId=${clientId}&days=7`, {
      headers: { Authorization: `Bearer ${trainerToken}` },
    });
    assert(trainerClientLogRes.status === 200, 'Trainer berhasil mengakses daily log klien binaannya (200 OK)');

    // ==========================================================
    // 5. FITUR BARU: OTP, CUSTOM MEAL, MAKRO, TRAINER INVITE
    // ==========================================================
    console.log('\nPhase 5: OTP, Custom Meals, Makro Meal & Trainer Invite');

    // 5.1 Trainer Registration
    const newTrainerEmail = `trainer-${Date.now()}@flowfits.test`;
    const regTrainerRes = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: newTrainerEmail,
        password: 'password123',
        fullName: 'Coach Barunya FlowFits',
        role: 'TRAINER',
      }),
    });
    const regTrainer = await regTrainerRes.json();
    assert(regTrainerRes.status === 201, 'Register Trainer baru berhasil (201 Created)');
    assert(regTrainer.data?.user?.role === 'TRAINER', 'Role pendaftar baru adalah TRAINER');

    // 5.2 OTP Send & Verify
    const otpSendRes = await fetch(`${baseUrl}/api/v1/auth/otp/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bima@flowfits.test' }),
    });
    const otpSendData = await otpSendRes.json();
    assert(otpSendRes.status === 200, 'POST /auth/otp/send berhasil (200 OK)');
    const receivedOtp = otpSendData.data?.debugOtp;

    if (receivedOtp) {
      const otpVerifyRes = await fetch(`${baseUrl}/api/v1/auth/otp/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bima@flowfits.test', otp: receivedOtp }),
      });
      assert(otpVerifyRes.status === 200, 'POST /auth/otp/verify berhasil (200 OK)');

      // Reset password test
      const resetRes = await fetch(`${baseUrl}/api/v1/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bima@flowfits.test', otp: receivedOtp, newPassword: 'password123' }),
      });
      assert(resetRes.status === 200, 'POST /auth/reset-password berhasil (200 OK)');
    }

    // 5.3 Custom Meals: Create & Verify
    const customMealRes = await fetch(`${baseUrl}/api/v1/custom-meals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientToken}`,
      },
      body: JSON.stringify({
        clientId,
        date: todayDate,
        mealCategory: 'SNACK',
        source: 'ai',
        portionG: 30,
        foodName: 'Whey Protein Shake',
        portionDescription: '1 Scoop 30g',
        calories: 140,
        protein: 27,
        carbs: 3,
        fats: 2,
      }),
    });
    const customMealData = await customMealRes.json();
    assert(customMealRes.status === 201, 'POST /custom-meals berhasil (201 Created)');
    const createdCustomMealId = customMealData.data?.customMeal?.id;
    assert(Boolean(createdCustomMealId), 'Custom meal ID valid dihasilkan');
    assert(
      customMealData.data?.customMeal?.source === 'ai',
      'Sumber gizi custom meal tersimpan'
    );
    assert(
      Number(customMealData.data?.customMeal?.portion_g) === 30,
      'Gram porsi custom meal tersimpan'
    );

    const badSourceRes = await fetch(`${baseUrl}/api/v1/custom-meals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${clientToken}`,
      },
      body: JSON.stringify({
        clientId,
        date: todayDate,
        mealCategory: 'SNACK',
        source: 'ngawur',
        foodName: 'Uji Sumber',
      }),
    });
    const badSourceData = await badSourceRes.json();
    const badSourceMealId = badSourceData.data?.customMeal?.id;
    assert(
      badSourceData.data?.customMeal?.source === 'manual',
      'Sumber asing jatuh ke manual'
    );

    // 5.4 Macro tracking in /today
    const todayMacroRes = await fetch(`${baseUrl}/api/v1/today?clientId=${clientId}&date=${todayDate}`, {
      headers: { Authorization: `Bearer ${clientToken}` },
    });
    const todayMacroData = await todayMacroRes.json();
    assert(todayMacroRes.status === 200, 'GET /today dengan Makro berhasil (200 OK)');
    assert(Boolean(todayMacroData.data?.meal?.macroSummary), 'Field meal.macroSummary tersedia');
    assert(typeof todayMacroData.data?.meal?.macroSummary?.consumed?.protein === 'number', 'Consumed protein terhitung');
    assert(Array.isArray(todayMacroData.data?.meal?.customMeals), 'Custom meals disertakan dalam /today');

    // Clean up custom meal
    for (const mealId of [createdCustomMealId, badSourceMealId]) {
      if (!mealId) continue;
      const delCustomRes = await fetch(`${baseUrl}/api/v1/custom-meals/${mealId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${clientToken}` },
      });
      assert(delCustomRes.status === 200, 'DELETE /custom-meals/:id berhasil (200 OK)');
    }

    // 5.5 Exercises Catalog (Workout Library)
    const exercisesRes = await fetch(
      `${baseUrl}/api/v1/exercises?q=push&limit=5`,
      { headers: { Authorization: `Bearer ${trainerToken}` } }
    );
    const exercisesData = await exercisesRes.json();
    assert(exercisesRes.status === 200, 'GET /exercises berhasil (200 OK)');
    assert(Array.isArray(exercisesData.data?.exercises), 'Daftar exercises berbentuk array');
    assert(exercisesData.data?.exercises?.length > 0, 'Pencarian exercise mengembalikan data');
    assert(Boolean(exercisesData.data?.filters?.bodyParts?.length), 'Filter body part tersedia');
    assert(typeof exercisesData.data?.pagination?.total === 'number', 'Pagination exercise tersedia');

    // 5.6 Trainer Invites: Create & List
    const inviteRes = await fetch(`${baseUrl}/api/v1/trainer/invites`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${trainerToken}`,
      },
      body: JSON.stringify({ clientEmail: `calon-klien-${Date.now()}@flowfits.test` }),
    });
    const inviteData = await inviteRes.json();
    assert(inviteRes.status === 201, 'POST /trainer/invites berhasil (201 Created)');
    assert(Boolean(inviteData.data?.invite?.invite_code), 'Kode undangan (invite_code) dihasilkan');

    const listInvitesRes = await fetch(`${baseUrl}/api/v1/trainer/invites`, {
      headers: { Authorization: `Bearer ${trainerToken}` },
    });
    const listInvitesData = await listInvitesRes.json();
    assert(listInvitesRes.status === 200, 'GET /trainer/invites berhasil (200 OK)');
    assert(Array.isArray(listInvitesData.data?.invites), 'Daftar invites berbentuk array');

    // ==========================================================
    // REKAPITULASI
    // ==========================================================
    console.log('\n========================================================');
    console.log(`  HASIL SMOKE TEST: ${passed} PASSED | ${failed} FAILED`);
    console.log('========================================================\n');

  } catch (err) {
    console.error('[ERROR] Terjadi eksepsi saat smoke test:', err);
    failed++;
  } finally {
    if (serverInstance) {
      serverInstance.close();
    }
    process.exit(failed > 0 ? 1 : 0);
  }
}

run();
