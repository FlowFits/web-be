/**
 * Unit test untuk FoodService (preset porsi rumah tangga & kalkulasi nutrisi).
 * Tidak membutuhkan koneksi DB.
 */
const assert = require('assert');
const {
  calculateNutrition,
  buildPortionPresets,
  formatFood,
} = require('../services/FoodService');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}: ${err.message}`);
    failed++;
  }
}

console.log('=== FoodService Portion Presets & Nutrition ===');

const nasi = {
  food_id: 'IDN-0500',
  food_name: 'Nasi putih',
  menu_type: 'INDONESIA',
  calories_per_100g: 130,
  protein_g_per_100g: 2.7,
  fat_g_per_100g: 0.3,
  carbs_g_per_100g: 28.2,
};

const telur = {
  food_id: 'IDN-0900',
  food_name: 'Telur ayam rebus',
  menu_type: 'INDONESIA',
  calories_per_100g: 155,
  protein_g_per_100g: 12.6,
  fat_g_per_100g: 10.6,
  carbs_g_per_100g: 1.1,
};

const abon = {
  food_id: 'IDN-0001',
  food_name: 'Abon',
  menu_type: 'INDONESIA',
  calories_per_100g: 280,
  protein_g_per_100g: 9.2,
  fat_g_per_100g: 28.4,
  carbs_g_per_100g: 0,
};

const susu = {
  food_id: 'IDN-0800',
  food_name: 'Susu sapi segar',
  menu_type: 'INDONESIA',
  calories_per_100g: 61,
  protein_g_per_100g: 3.2,
  fat_g_per_100g: 3.5,
  carbs_g_per_100g: 4.3,
};

test('Nasi putih mendapat preset mangkuk/piring (default 150g)', () => {
  const formatted = formatFood(nasi);
  assert.strictEqual(formatted.defaultPortion.grams, 150);
  assert.strictEqual(formatted.defaultPortion.calories, 195);
  assert.strictEqual(formatted.defaultPortion.carbs, 42.3);
  assert.strictEqual(formatted.portionPresets.length, 3);
});

test('Telur ayam mendapat preset butir (default 55g)', () => {
  const presets = buildPortionPresets(telur);
  const def = presets.find((p) => p.isDefault);
  assert.strictEqual(def.key, '1_butir');
  assert.strictEqual(def.grams, 55);
  assert.strictEqual(def.calories, 85);
});

test('Abon mendapat preset sendok makan (default 15g)', () => {
  const presets = buildPortionPresets(abon);
  const def = presets.find((p) => p.isDefault);
  assert.strictEqual(def.key, '1_sdm');
  assert.strictEqual(def.grams, 15);
  assert.strictEqual(def.calories, 42);
});

test('Susu mendapat preset gelas (default 200ml)', () => {
  const presets = buildPortionPresets(susu);
  const def = presets.find((p) => p.isDefault);
  assert.strictEqual(def.key, 'medium_glass');
  assert.strictEqual(def.grams, 200);
  assert.strictEqual(def.calories, 122);
});

test('formatFood dengan query grams=250 menghitung field computed', () => {
  const formatted = formatFood(nasi, 250);
  assert.ok(formatted.computed);
  assert.strictEqual(formatted.computed.grams, 250);
  assert.strictEqual(formatted.computed.calories, 325);
});

test('calculateNutrition menolak grams <= 0', () => {
  assert.throws(() => calculateNutrition(nasi, 0), /grams harus/);
  assert.throws(() => calculateNutrition(nasi, -50), /grams harus/);
});

console.log(`\nRESULT: ${passed} PASSED | ${failed} FAILED`);
process.exit(failed > 0 ? 1 : 0);
