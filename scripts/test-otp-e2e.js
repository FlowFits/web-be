// E2E: alur OTP register (mobile) + kompatibilitas web-fe.
require('dotenv').config();
// Selalu pakai mode console supaya test tidak butuh SMTP.
process.env.OTP_MODE = 'console';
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
  const emailOtp = `otp-e2e-${stamp}@flowfits.test`;
  const emailLegacy = `legacy-e2e-${stamp}@flowfits.test`;

  const call = (method, path, body) =>
    fetch(`${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then(async (r) => ({ status: r.status, json: await r.json().catch(() => null) }));

  try {
    console.log('\n=== 1. Register mobile (emailVerification: true) ===');
    const reg = await call('POST', '/api/v1/auth/register', {
      email: emailOtp,
      password: 'password123',
      fullName: 'OTP E2E',
      role: 'CLIENT',
      emailVerification: true,
    });
    assert(reg.status === 201, `status 201 (dapat ${reg.status})`, JSON.stringify(reg.json));
    const d = reg.json?.data;
    assert(!d?.token, 'tidak ada token sebelum verifikasi');
    assert(d?.otpSent === true, 'otpSent true');
    assert(typeof d?.debugOtp === 'string' && d.debugOtp.length === 6, `debugOtp 6 digit (dapat ${d?.debugOtp})`);

    console.log('\n=== 2. OTP register tidak bisa dipakai untuk reset password ===');
    const wrongType = await call('POST', '/api/v1/auth/otp/verify', {
      email: emailOtp,
      otp: d?.debugOtp,
      type: 'forget-password',
    });
    assert(wrongType.status === 400, `type salah -> 400 (dapat ${wrongType.status})`);

    console.log('\n=== 3. Verify dengan type register -> token ===');
    const verify = await call('POST', '/api/v1/auth/otp/verify', {
      email: emailOtp,
      otp: d?.debugOtp,
      type: 'register',
    });
    assert(verify.status === 200, `status 200 (dapat ${verify.status})`, JSON.stringify(verify.json));
    assert(typeof verify.json?.data?.token === 'string', 'token diterbitkan');
    assert(verify.json?.data?.user?.email === emailOtp, 'user dikembalikan');
    assert(verify.json?.data?.user?.hasPersonalization === false, 'hasPersonalization false');

    console.log('\n=== 4. OTP register hangus setelah dipakai ===');
    const reuse = await call('POST', '/api/v1/auth/otp/verify', {
      email: emailOtp,
      otp: d?.debugOtp,
      type: 'register',
    });
    assert(reuse.status === 400, `pakai ulang -> 400 (dapat ${reuse.status})`);

    console.log('\n=== 5. Token hasil verifikasi bisa dipakai /auth/me ===');
    const me = await fetch(`${base}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${verify.json?.data?.token}` },
    });
    assert(me.status === 200, `GET /auth/me 200 (dapat ${me.status})`);

    console.log('\n=== 6. Lupa password tetap berjalan (type default) ===');
    const send = await call('POST', '/api/v1/auth/otp/send', { email: emailOtp });
    assert(send.status === 200, `otp/send 200 (dapat ${send.status})`);
    const otp2 = send.json?.data?.debugOtp;
    const verify2 = await call('POST', '/api/v1/auth/otp/verify', { email: emailOtp, otp: otp2 });
    assert(verify2.status === 200, `verify forget-password 200 (dapat ${verify2.status})`);
    const reset = await call('POST', '/api/v1/auth/reset-password', {
      email: emailOtp,
      otp: otp2,
      newPassword: 'password456',
    });
    assert(reset.status === 200, `reset-password 200 (dapat ${reset.status})`, JSON.stringify(reset.json));

    console.log('\n=== 7. Kompatibilitas web-fe: register tanpa flag tetap dapat token ===');
    const legacy = await call('POST', '/api/v1/auth/register', {
      email: emailLegacy,
      password: 'password123',
      fullName: 'Legacy Web',
      role: 'CLIENT',
    });
    assert(legacy.status === 201, `status 201 (dapat ${legacy.status})`);
    assert(typeof legacy.json?.data?.token === 'string', 'token langsung diterbitkan');
    assert(!legacy.json?.data?.otpSent, 'tidak mengirim OTP');

    console.log('\n=== 8. Login dengan password baru ===');
    const login = await call('POST', '/api/v1/auth/login', {
      email: emailOtp,
      password: 'password456',
    });
    assert(login.status === 200, `login 200 (dapat ${login.status})`);
  } finally {
    console.log('\n=== Cleanup ===');
    for (const email of [emailOtp, emailLegacy]) {
      try {
        const [users] = await db.query('SELECT id FROM users WHERE email = ?', [email]);
        for (const u of users) {
          await db.query('DELETE FROM verification WHERE identifier = ?', [email]);
          await db.query('DELETE FROM users WHERE id = ?', [u.id]);
        }
      } catch (e) {
        console.error('  [WARN] cleanup gagal:', e.message);
      }
    }
    server.close();
    try { await db.end(); } catch (_) {}
  }

  console.log(`\n========================================================`);
  console.log(`  HASIL E2E OTP: ${passed} PASSED | ${failed} FAILED`);
  console.log(`========================================================`);
  process.exit(failed ? 1 : 0);
}

run().catch((e) => {
  console.error('E2E error:', e);
  process.exit(1);
});
