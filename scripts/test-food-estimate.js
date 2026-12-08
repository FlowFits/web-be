/**
 * Unit test untuk FoodEstimateService
 * (katalog -> riwayat user -> shared cache -> AI -> heuristik).
 * Tidak membutuhkan koneksi DB maupun API key eksternal.
 */
const assert = require('assert');
const {
  FoodEstimateService,
  parseFoodQuery,
  scoreFoodMatch,
  sanitizeEstimate,
} = require('../services/FoodEstimateService');

let passed = 0;
let failed = 0;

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

(async () => {
  console.log('=== 1. parseFoodQuery ===');

  await test('Parse "2 potong ayam goreng kalasan"', () => {
    const p = parseFoodQuery('2 potong ayam goreng kalasan');
    assert.strictEqual(p.multiplier, 2);
    assert.strictEqual(p.portionUnit, 'potong');
    assert.strictEqual(p.cleanFoodName, 'ayam goreng kalasan');
    assert.strictEqual(p.isComposite, false);
  });

  await test('Parse "setengah piring nasi putih"', () => {
    const p = parseFoodQuery('setengah piring nasi putih');
    assert.strictEqual(p.multiplier, 0.5);
    assert.strictEqual(p.portionUnit, 'piring');
    assert.strictEqual(p.cleanFoodName, 'nasi putih');
  });

  await test('Parse "dada ayam 150g"', () => {
    const p = parseFoodQuery('dada ayam 150g');
    assert.strictEqual(p.explicitGrams, 150);
    assert.strictEqual(p.cleanFoodName, 'dada ayam');
  });

  await test('Deteksi menu gabungan "1 porsi ayam geprek + nasi + es teh manis"', () => {
    const p = parseFoodQuery('1 porsi ayam geprek + nasi + es teh manis');
    assert.strictEqual(p.isComposite, true);
  });

  console.log('=== 2. scoreFoodMatch & sanitizeEstimate ===');

  await test('Exact match mendapat skor 1.0', () => {
    assert.strictEqual(scoreFoodMatch('nasi putih', 'Nasi putih'), 1.0);
  });

  await test('Match sebagian tinggi ("ayam goreng kalasan" -> "Ayam goreng kalasan paha")', () => {
    const score = scoreFoodMatch('ayam goreng kalasan', 'Ayam goreng kalasan paha');
    assert.ok(score >= 0.7, `expected >= 0.7, got ${score}`);
  });

  await test('Makanan berbeda ("seblak ceker" vs "Ayam goreng") skor 0', () => {
    assert.strictEqual(scoreFoodMatch('seblak ceker', 'Ayam goreng'), 0);
  });

  await test('sanitizeEstimate memperbaiki kalori yang tidak konsisten dengan makro', () => {
    const clean = sanitizeEstimate({
      foodName: 'Seblak ceker',
      defaultPortionLabel: '1 mangkuk',
      estimatedGrams: 250,
      calories: 50, // terlalu kecil vs 12*4 + 45*4 + 18*9 = 390
      protein: 12,
      carbs: 45,
      fats: 18,
      confidence: 'medium',
    });
    assert.strictEqual(clean.calories, 390);
  });

  console.log('=== 3. Kaskade FoodEstimateService ===');

  await test('Tahap 1: cocok di katalog `foods` tanpa panggil cache/AI', async () => {
    let aiCalled = false;
    const svc = new FoodEstimateService({
      foodRepository: {
        async search() {
          return {
            rows: [
              {
                food_id: 'IDN-0035',
                food_name: 'Ayam goreng kalasan paha',
                menu_type: 'INDONESIA',
                calories_per_100g: 275,
                protein_g_per_100g: 37.4,
                fat_g_per_100g: 12.2,
                carbs_g_per_100g: 1.3,
              },
            ],
          };
        },
      },
      foodEstimateRepository: {
        async findByNormalizedKey() {
          throw new Error('cache should not be called');
        },
      },
      openAiClient: {
        isConfigured: () => true,
        async generateStructuredJson() {
          aiCalled = true;
        },
      },
    });

    const res = await svc.estimate({ query: '2 potong ayam goreng kalasan' });
    assert.strictEqual(res.source, 'catalog');
    assert.strictEqual(res.matchedFoodId, 'IDN-0035');
    assert.strictEqual(res.estimatedGrams, 200);
    assert.strictEqual(res.calories, 550);
    assert.strictEqual(aiCalled, false);
  });

  await test('Riwayat user dipakai sebelum cache & AI', async () => {
    let cacheCalled = false;
    let aiCalled = false;
    const svc = new FoodEstimateService({
      foodRepository: { async search() { return { rows: [] }; } },
      customMealRepository: {
        async findRecentByClient(clientId) {
          assert.strictEqual(clientId, 'client-1');
          return [
            {
              food_name: 'Nasi Goreng Mawar',
              portion_g: 100,
              calories: 0,
              protein: 0,
              carbs: 0,
              fats: 0,
            },
            {
              food_name: 'Nasi Goreng Mawar',
              portion_description: '250 g • 420 kkal • 12g P • 55g K • 16g L',
              portion_g: 250,
              calories: 420,
              protein: 12,
              carbs: 55,
              fats: 16,
              food_id: null,
              estimate_cache_id: 'cache-9',
            },
          ];
        },
      },
      foodEstimateRepository: {
        async findByNormalizedKey() {
          cacheCalled = true;
          return null;
        },
      },
      openAiClient: {
        isConfigured: () => true,
        async generateStructuredJson() {
          aiCalled = true;
        },
      },
    });

    const res = await svc.estimate({ query: 'nasi goreng mawar', clientId: 'client-1' });
    assert.strictEqual(res.source, 'user_history');
    assert.strictEqual(res.calories, 420);
    assert.strictEqual(res.estimatedGrams, 250);
    assert.strictEqual(res.cacheId, 'cache-9');
    assert.strictEqual(res.portionDescription, '250 g');
    assert.strictEqual(cacheCalled, false);
    assert.strictEqual(aiCalled, false);
  });

  await test('Riwayat user diskalakan saat query menyebut gram eksplisit', async () => {
    const svc = new FoodEstimateService({
      foodRepository: { async search() { return { rows: [] }; } },
      customMealRepository: {
        async findRecentByClient() {
          return [
            {
              food_name: 'Nasi Goreng Mawar',
              portion_g: 300,
              calories: 600,
              protein: 18,
              carbs: 78,
              fats: 24,
            },
          ];
        },
      },
      foodEstimateRepository: {
        async findByNormalizedKey() {
          throw new Error('cache should not be called');
        },
      },
      openAiClient: { isConfigured: () => false },
    });

    const res = await svc.estimate({ query: '150g nasi goreng mawar', clientId: 'client-1' });
    assert.strictEqual(res.source, 'user_history');
    assert.strictEqual(res.calories, 300);
    assert.strictEqual(res.estimatedGrams, 150);
  });

  await test('Tahap 2: hit shared cache lintas user & kalikan porsi 2x', async () => {
    let usageIncremented = false;
    const svc = new FoodEstimateService({
      foodRepository: { async search() { return { rows: [] }; } },
      foodEstimateRepository: {
        async findByNormalizedKey(key) {
          assert.strictEqual(key, 'es kopi susu gula aren');
          return {
            id: 'cache-1',
            food_name: 'Es Kopi Susu Gula Aren',
            default_portion_label: '1 cup (250 ml)',
            estimated_grams: 250,
            calories: 210,
            protein: 4,
            carbs: 32,
            fats: 7,
            confidence: 'medium',
            usage_count: 5,
          };
        },
        async incrementUsage() {
          usageIncremented = true;
        },
      },
      openAiClient: { isConfigured: () => false },
    });

    const res = await svc.estimate({ query: '2 gelas es kopi susu gula aren' });
    assert.strictEqual(res.source, 'shared_cache');
    assert.strictEqual(res.cacheId, 'cache-1');
    assert.strictEqual(res.calories, 420);
    assert.strictEqual(res.usageCount, 6);
    assert.strictEqual(usageIncremented, true);
  });

  await test('Tahap 3: panggil AI, simpan ke shared cache, lalu kembalikan hasil', async () => {
    let savedToCache = null;
    const svc = new FoodEstimateService({
      foodRepository: { async search() { return { rows: [] }; } },
      foodEstimateRepository: {
        async findByNormalizedKey() { return null; },
        async upsertEstimate(payload) {
          savedToCache = payload;
          return { id: 'cache-new', ...payload };
        },
      },
      openAiClient: {
        isConfigured: () => true,
        async generateStructuredJson() {
          return {
            data: {
              isFood: true,
              foodName: 'Seblak Ceker',
              defaultPortionLabel: '1 mangkuk sedang',
              estimatedGrams: 280,
              calories: 430,
              protein: 15,
              carbs: 52,
              fats: 18,
              confidence: 'medium',
              notes: 'Estimasi seblak kerupuk + ceker kuah pedas.',
            },
          };
        },
      },
    });

    const res = await svc.estimate({ query: '1 mangkuk seblak ceker' });
    assert.strictEqual(res.source, 'ai');
    assert.strictEqual(res.cacheId, 'cache-new');
    assert.strictEqual(res.calories, 430);
    assert.ok(savedToCache);
    assert.strictEqual(savedToCache.normalizedKey, 'seblak ceker');
  });

  await test('Fallback heuristik bila AI belum dikonfigurasi', async () => {
    const svc = new FoodEstimateService({
      foodRepository: { async search() { return { rows: [] }; } },
      foodEstimateRepository: { async findByNormalizedKey() { return null; } },
      openAiClient: { isConfigured: () => false },
    });

    const res = await svc.estimate({ query: '1 mangkuk seblak ceker' });
    assert.strictEqual(res.source, 'heuristic');
    assert.strictEqual(res.confidence, 'low');
    assert.ok(res.calories > 0);
  });

  console.log('=== 4. Production Hardening (Anti-Abuse & Anti-Cache-Poisoning) ===');

  await test('Menolak query terlalu panjang (>120 karakter) dan query angka saja', async () => {
    assert.throws(() => parseFoodQuery('a'.repeat(121)), /maksimal 120/);
    assert.throws(() => parseFoodQuery('123456'), /valid/);
    assert.throws(() => parseFoodQuery('x'), /minimal 2/);
  });

  await test('Menolak input non-makanan (isFood: false) dan TIDAK menyimpan ke cache', async () => {
    let cacheWriteCalled = false;
    const svc = new FoodEstimateService({
      foodRepository: { async search() { return { rows: [] }; } },
      foodEstimateRepository: {
        async findByNormalizedKey() { return null; },
        async upsertEstimate() { cacheWriteCalled = true; },
      },
      openAiClient: {
        isConfigured: () => true,
        async generateStructuredJson() {
          return {
            data: {
              isFood: false,
              foodName: '',
              defaultPortionLabel: '',
              estimatedGrams: 0,
              calories: 0,
              protein: 0,
              carbs: 0,
              fats: 0,
              confidence: 'low',
              notes: 'Bukan makanan',
            },
          };
        },
      },
    });

    await assert.rejects(
      () => svc.estimate({ query: 'halo apa kabar hari ini' }),
      /tidak dikenali sebagai makanan/
    );
    assert.strictEqual(cacheWriteCalled, false);
  });

  console.log(`\nRESULT: ${passed} PASSED | ${failed} FAILED`);
  process.exit(failed > 0 ? 1 : 0);
})();
