/**
 * Unit test policy kalori berbasis BMI.
 *
 * Jalankan dari web-be:
 *   node scripts/test-nutrition-targets.js
 */
require('dotenv').config();

const healthMetricService = require('../services/HealthMetricService');
const db = require('../src/config/database');

let passed = 0;
let failed = 0;

function assert(cond, name, details = '') {
  if (cond) {
    console.log(`  [PASS] ${name}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${name}${details ? ` (${details})` : ''}`);
    failed++;
  }
}

function profile({ weight, height, age, gender, goal, activity }) {
  return {
    current_weight: weight,
    height,
    age,
    gender,
    goal,
    activity_level: activity,
  };
}

function target(input) {
  return healthMetricService.computeNutritionTargets(profile(input));
}

async function run() {
  console.log('=== Normal BMI — goal delta lama ===');
  const alex = target({
    weight: 68,
    height: 167,
    age: 19,
    gender: 'MALE',
    goal: 'WEIGHT_LOSS',
    activity: 'SEDENTARY',
  });
  assert(alex.bmiCategory === 'NORMAL', `Alex BMI NORMAL (${alex.bmiCategory})`);
  assert(alex.bmi === 24.4, `Alex BMI 24.4 (${alex.bmi})`);
  assert(alex.finalDelta === -500, `Alex finalDelta -500 (${alex.finalDelta})`);
  assert(alex.calories === 1460, `Alex kalori 1460 (${alex.calories})`);
  assert(alex.safetyOverride === false, 'Alex bukan safety override');

  console.log('\n=== Underweight + WEIGHT_LOSS — safety override ===');
  const under = target({
    weight: 50,
    height: 170,
    age: 25,
    gender: 'MALE',
    goal: 'WEIGHT_LOSS',
    activity: 'SEDENTARY',
  });
  assert(under.bmiCategory === 'UNDERWEIGHT', `Kategori UNDERWEIGHT (${under.bmiCategory})`);
  assert(under.bmiTier === 'UNDERWEIGHT', `Tier UNDERWEIGHT (${under.bmiTier})`);
  assert(under.safetyOverride === true, 'Safety override aktif');
  assert(under.finalDelta === 346, `Surplus +346 (${under.finalDelta})`);
  assert(under.calories === 2080, `Kalori 2080 (${under.calories})`);

  console.log('\n=== Underweight severe + MAINTENANCE ===');
  const severeUnder = target({
    weight: 45,
    height: 170,
    age: 25,
    gender: 'MALE',
    goal: 'MAINTENANCE',
    activity: 'SEDENTARY',
  });
  assert(
    severeUnder.bmiTier === 'UNDERWEIGHT_SEVERE',
    `Tier UNDERWEIGHT_SEVERE (${severeUnder.bmiTier})`
  );
  assert(severeUnder.finalDelta === 418, `Surplus +418 (${severeUnder.finalDelta})`);
  assert(severeUnder.calories === 2090, `Kalori 2090 (${severeUnder.calories})`);

  console.log('\n=== Overweight + WEIGHT_LOSS ===');
  const overweight = target({
    weight: 80,
    height: 170,
    age: 30,
    gender: 'MALE',
    goal: 'WEIGHT_LOSS',
    activity: 'SEDENTARY',
  });
  assert(overweight.bmiCategory === 'OVERWEIGHT', `Kategori OVERWEIGHT (${overweight.bmiCategory})`);
  assert(overweight.finalDelta === -309, `Defisit -309 (${overweight.finalDelta})`);
  assert(overweight.calories === 1750, `Kalori 1750 (${overweight.calories})`);

  console.log('\n=== Overweight + MUSCLE_GAIN — maintenance ===');
  const overweightGain = target({
    weight: 80,
    height: 170,
    age: 30,
    gender: 'MALE',
    goal: 'MUSCLE_GAIN',
    activity: 'SEDENTARY',
  });
  assert(overweightGain.finalDelta === 0, `Maintenance 0 (${overweightGain.finalDelta})`);
  assert(overweightGain.calories === 2060, `Kalori 2060 (${overweightGain.calories})`);

  console.log('\n=== Obese I + MUSCLE_GAIN — deficit kecil ===');
  const obeseGain = target({
    weight: 95,
    height: 170,
    age: 30,
    gender: 'MALE',
    goal: 'MUSCLE_GAIN',
    activity: 'SEDENTARY',
  });
  assert(obeseGain.bmiTier === 'OBESE_I', `Tier OBESE_I (${obeseGain.bmiTier})`);
  assert(obeseGain.finalDelta === -224, `Defisit -224 (${obeseGain.finalDelta})`);
  assert(obeseGain.calories === 2020, `Kalori 2020 (${obeseGain.calories})`);
  assert(obeseGain.safetyOverride === false, 'Bukan safety override, tapi policy BMI aktif');

  console.log('\n=== Obese II + WEIGHT_LOSS ===');
  const severeObese = target({
    weight: 110,
    height: 170,
    age: 30,
    gender: 'MALE',
    goal: 'WEIGHT_LOSS',
    activity: 'SEDENTARY',
  });
  assert(severeObese.bmiTier === 'OBESE_II', `Tier OBESE_II (${severeObese.bmiTier})`);
  assert(severeObese.finalDelta === -606, `Defisit -606 (${severeObese.finalDelta})`);
  assert(severeObese.calories === 1820, `Kalori 1820 (${severeObese.calories})`);

  console.log('\n=== BMI tidak tersedia — fallback goal ===');
  const missing = target({
    weight: null,
    height: null,
    age: 30,
    gender: 'MALE',
    goal: 'WEIGHT_LOSS',
    activity: 'MODERATE',
  });
  assert(missing.bmi === null, `BMI null (${missing.bmi})`);
  assert(missing.bmiCategory === null, `Kategori null (${missing.bmiCategory})`);
  assert(missing.finalDelta === -500, `Fallback goal -500 (${missing.finalDelta})`);
  assert(missing.calories === 1500, `Kalori fallback 1500 (${missing.calories})`);
  assert(missing.policyApplied === false, 'Policy BMI tidak diterapkan');

  console.log('\n=== Floor perempuan 1200 ===');
  const femaleFloor = target({
    weight: 55,
    height: 160,
    age: 30,
    gender: 'FEMALE',
    goal: 'WEIGHT_LOSS',
    activity: 'SEDENTARY',
  });
  assert(femaleFloor.calories === 1200, `Kalori floor 1200 (${femaleFloor.calories})`);

  console.log('\n=== Traceability ===');
  assert(alex.policyVersion === 'v2-bmi', `policyVersion v2-bmi (${alex.policyVersion})`);
  assert(typeof alex.reason === 'string' && alex.reason.length > 0, 'reason tersedia');
  assert(alex.goalDelta === -500, 'goalDelta tersimpan');
  assert(alex.bmiPolicyDelta === 0, 'bmiPolicyDelta normal = 0');
  assert(alex.tdeeSource === 'BMR_ACTIVITY', `tdeeSource BMR_ACTIVITY (${alex.tdeeSource})`);

  console.log(`\nRESULT: ${passed} PASSED | ${failed} FAILED`);
  await db.end().catch(() => {});
  process.exit(failed === 0 ? 0 : 1);
}

run().catch(async (error) => {
  console.error('TEST ERROR:', error);
  await db.end().catch(() => {});
  process.exit(1);
});
