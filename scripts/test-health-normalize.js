// Uji normalisasi HealthProfileService memakai label persis dari UI mobile.
require('dotenv').config();
const svc = require('../services/HealthProfileService');

let pass = 0;
let fail = 0;

function expectNormalized(field, input, expected) {
  const data = { [field]: input };
  try {
    svc.validate(data);
    if (data[field] === expected) {
      console.log(`  [PASS] ${field} '${input}' -> '${data[field]}'`);
      pass++;
    } else {
      console.log(`  [FAIL] ${field} '${input}' -> '${data[field]}', expected '${expected}'`);
      fail++;
    }
  } catch (e) {
    console.log(`  [FAIL] ${field} '${input}' dilempar 400: ${e.message}`);
    fail++;
  }
}

function expectRejected(field, input) {
  const data = { [field]: input };
  try {
    svc.validate(data);
    console.log(`  [FAIL] ${field} '${input}' seharusnya ditolak, diterima sebagai '${data[field]}'`);
    fail++;
  } catch (e) {
    console.log(`  [PASS] ${field} '${input}' ditolak: ${e.message}`);
    pass++;
  }
}

console.log('=== activityLevel (label UI Step 1) ===');
expectNormalized('activityLevel', 'Sedentary', 'SEDENTARY');
expectNormalized('activityLevel', 'Lightly Active', 'LIGHT');
expectNormalized('activityLevel', 'Very Active', 'VERY_ACTIVE');

console.log('=== experienceLevel (label UI Step 2) ===');
expectNormalized('experienceLevel', 'Beginner', 'BEGINNER');
expectNormalized('experienceLevel', 'Intermediate', 'INTERMEDIATE');
expectNormalized('experienceLevel', 'Advanced', 'ADVANCED');

console.log('=== gender (label UI Step 1) - regresi ===');
expectNormalized('gender', 'Male', 'MALE');
expectNormalized('gender', 'Female', 'FEMALE');
expectNormalized('gender', 'Others', 'OTHER');

console.log('=== input enum mentah tetap diterima (web-fe lama) ===');
expectNormalized('activityLevel', 'MODERATE', 'MODERATE');
expectNormalized('experienceLevel', 'ADVANCED', 'ADVANCED');

console.log('=== goal (matriks Target Utama Step 1) ===');
expectNormalized('goal', 'WEIGHT_LOSS', 'WEIGHT_LOSS');
expectNormalized('goal', 'MUSCLE_GAIN', 'MUSCLE_GAIN');
expectNormalized('goal', 'RECOMPOSITION', 'RECOMPOSITION');
expectNormalized('goal', 'ENDURANCE', 'ENDURANCE');
expectNormalized('goal', 'MAINTENANCE', 'MAINTENANCE');
expectRejected('goal', 'FAT_LOSS');

console.log('=== nilai sampah tetap ditolak ===');
expectRejected('activityLevel', 'Super Lazy');
expectRejected('experienceLevel', 'Pro');

console.log('=== field nullable dilewati (tidak dikirim mobile) ===');
try {
  svc.validate({ currentWeight: 70, height: 170, goal: 'WEIGHT_LOSS' });
  console.log('  [PASS] tanpa field opsional -> lolos');
  pass++;
} catch (e) {
  console.log(`  [FAIL] tanpa field opsional -> ${e.message}`);
  fail++;
}

console.log(`\nRESULT: ${pass} PASSED | ${fail} FAILED`);
process.exit(fail ? 1 : 0);
