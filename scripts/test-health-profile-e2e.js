// Uji end-to-end penyocokan health profile mobile -> backend.
// Mengirim payload PERSIS seperti yang dikirim layar onboarding mobile
// (label manusiawi), lalu memastikan tersimpan sebagai enum di DB.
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
  const email = `hp-e2e-${stamp}@flowfits.test`;

  const auth = { 'Content-Type': 'application/json' };
  const call = (method, path, body, token) =>
    fetch(`${base}${path}`, {
      method,
      headers: {
        ...auth,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

  try {
    console.log('\n=== 1. Registrasi user CLIENT baru ===');
    const reg = await call('POST', '/api/v1/auth/register', {
      email,
      password: 'password123',
      fullName: 'E2E Health Profile',
      role: 'CLIENT',
    });
    assert(reg.status === 201, `register 201 (dapat ${reg.status})`);

    const login = await call('POST', '/api/v1/auth/login', {
      email,
      password: 'password123',
    });
    const token = login.json?.data?.token;
    const userId = login.json?.data?.user?.id;
    assert(Boolean(token), 'token diterima');
    assert(Boolean(userId), 'userId diterima');

    console.log('\n=== 2. POST payload persis dari mobile (label UI) ===');
    const mobilePayload = {
      userId,
      currentWeight: 72.5,
      height: 171,
      goal: 'WEIGHT_LOSS', // sudah di-map mobile oleh _mapGoalToBackend
      injuries: ['Knee'],
      allergies: ['Peanut'],
      age: 27,
      gender: 'Others', // label UI Step 1
      activityLevel: 'Lightly Active', // label UI Step 1
      experienceLevel: 'Beginner', // label UI Step 2
    };
    const created = await call('POST', '/api/v1/health-profile', mobilePayload, token);
    assert(created.status === 201, `POST 201 (dapat ${created.status})`, JSON.stringify(created.json));
    const createdProfile = created.json?.data?.healthProfile;
    assert(createdProfile?.age === 27, `age tersimpan 27 (dapat ${createdProfile?.age})`);
    assert(
      createdProfile?.gender === 'OTHER',
      `gender ternormalisasi OTHER (dapat ${createdProfile?.gender})`
    );
    assert(
      createdProfile?.activity_level === 'LIGHT',
      `activity_level ternormalisasi LIGHT (dapat ${createdProfile?.activity_level})`
    );
    assert(
      createdProfile?.experience_level === 'BEGINNER',
      `experience_level ternormalisasi BEGINNER (dapat ${createdProfile?.experience_level})`
    );

    console.log('\n=== 3. GET kembali - field baru ikut terbaca ===');
    const got = await call('GET', `/api/v1/health-profile?userId=${userId}`, null, token);
    const p = got.json?.data?.healthProfile;
    assert(got.status === 200, `GET 200 (dapat ${got.status})`);
    assert(p?.age === 27, `GET age 27 (dapat ${p?.age})`);
    assert(p?.gender === 'OTHER', `GET gender OTHER (dapat ${p?.gender})`);
    assert(p?.activity_level === 'LIGHT', `GET activity LIGHT (dapat ${p?.activity_level})`);
    assert(
      p?.experience_level === 'BEGINNER',
      `GET experience BEGINNER (dapat ${p?.experience_level})`
    );
    assert(Array.isArray(p?.injuries) && p.injuries[0] === 'Knee', 'injuries tetap array');

    console.log('\n=== 4. PUT update sebagian (umum saat edit profil) ===');
    const upd = await call(
      'PUT',
      '/api/v1/health-profile',
      { ...mobilePayload, activityLevel: 'Very Active' },
      token
    );
    assert(upd.status === 200, `PUT 200 (dapat ${upd.status})`, JSON.stringify(upd.json));
    const updProfile = upd.json?.data?.healthProfile;
    assert(
      updProfile?.activity_level === 'VERY_ACTIVE',
      `activity update -> VERY_ACTIVE (dapat ${updProfile?.activity_level})`
    );
    assert(
      updProfile?.experience_level === 'BEGINNER',
      `experience tidak ikut hilang (dapat ${updProfile?.experience_level})`
    );
    assert(updProfile?.age === 27, `age tidak ikut hilang (dapat ${updProfile?.age})`);

    console.log('\n=== 4b. Goal matriks baru (Recomposition & Endurance) ===');
    const goalRecomp = await call(
      'PUT',
      '/api/v1/health-profile',
      { userId, currentWeight: 72.5, height: 171, goal: 'RECOMPOSITION' },
      token
    );
    assert(
      goalRecomp.status === 200,
      `goal RECOMPOSITION 200 (dapat ${goalRecomp.status})`,
      JSON.stringify(goalRecomp.json)
    );
    assert(
      goalRecomp.json?.data?.healthProfile?.goal === 'RECOMPOSITION',
      `goal RECOMPOSITION tersimpan (dapat ${goalRecomp.json?.data?.healthProfile?.goal})`
    );

    const goalEndurance = await call(
      'PUT',
      '/api/v1/health-profile',
      { userId, currentWeight: 72.5, height: 171, goal: 'ENDURANCE' },
      token
    );
    assert(
      goalEndurance.status === 200,
      `goal ENDURANCE 200 (dapat ${goalEndurance.status})`,
      JSON.stringify(goalEndurance.json)
    );
    assert(
      goalEndurance.json?.data?.healthProfile?.goal === 'ENDURANCE',
      `goal ENDURANCE tersimpan (dapat ${goalEndurance.json?.data?.healthProfile?.goal})`
    );

    console.log('\n=== 5. Nilai sampah tetap ditolak (tidak diam-diam diterima) ===');
    const bad1 = await call(
      'PUT',
      '/api/v1/health-profile',
      { ...mobilePayload, activityLevel: 'Super Lazy' },
      token
    );
    assert(bad1.status === 400, `activityLevel sampah -> 400 (dapat ${bad1.status})`);
    const bad2 = await call(
      'PUT',
      '/api/v1/health-profile',
      { ...mobilePayload, experienceLevel: 'Pro' },
      token
    );
    assert(bad2.status === 400, `experienceLevel sampah -> 400 (dapat ${bad2.status})`);

    console.log('\n=== 6. Field nullable: mobile tidak mengirim (null-aware) ===');
    const partial = await call(
      'PUT',
      '/api/v1/health-profile',
      {
        userId,
        currentWeight: 73,
        height: 171,
        goal: 'WEIGHT_LOSS',
        injuries: ['Knee'],
        allergies: ['Peanut'],
        // age/gender/activityLevel/experienceLevel tidak dikirim
      },
      token
    );
    const pp = partial.json?.data?.healthProfile;
    assert(partial.status === 200, `PUT tanpa field opsional 200 (dapat ${partial.status})`);
    assert(pp?.age === 27, `age lama tidak hilang (dapat ${pp?.age})`);
    assert(
      pp?.activity_level === 'VERY_ACTIVE',
      `activity lama tidak hilang (dapat ${pp?.activity_level})`
    );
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
    try {
      await db.end();
    } catch (_) {}
  }

  console.log(`\n========================================================`);
  console.log(`  HASIL E2E HEALTH PROFILE: ${passed} PASSED | ${failed} FAILED`);
  console.log(`========================================================`);
  process.exit(failed ? 1 : 0);
}

run().catch((e) => {
  console.error('E2E error:', e);
  process.exit(1);
});
