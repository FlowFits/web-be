const foodRepository = require('../repositories/FoodRepository');
const foodEstimateRepository = require('../repositories/FoodEstimateRepository');
const customMealRepository = require('../repositories/CustomMealRepository');
const openAiClient = require('./ai/OpenAiClient');
const { buildPortionPresets, calculateNutrition } = require('./FoodService');
const { ApiError } = require('../middleware/errorHandler');

const MAX_QUERY_LENGTH = 120;

const FOOD_ESTIMATE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'isFood',
    'foodName',
    'defaultPortionLabel',
    'estimatedGrams',
    'calories',
    'protein',
    'carbs',
    'fats',
    'confidence',
    'notes',
  ],
  properties: {
    isFood: { type: 'boolean' },
    foodName: { type: 'string' },
    defaultPortionLabel: { type: 'string' },
    estimatedGrams: { type: 'number' },
    calories: { type: 'number' },
    protein: { type: 'number' },
    carbs: { type: 'number' },
    fats: { type: 'number' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    notes: { type: 'string' },
  },
};

const PORTION_UNIT_GRAMS = {
  piring: 200,
  mangkuk: 150,
  mangkok: 150,
  porsi: 150,
  bungkus: 180,
  kotak: 200,
  potong: 100,
  ekor: 120,
  buah: 100,
  butir: 55,
  siung: 5,
  iris: 30,
  lembar: 30,
  gelas: 200,
  cup: 200,
  botol: 300,
  kaleng: 330,
  sdm: 15,
  sendok: 15,
  sdt: 5,
  tusuk: 25,
  biji: 40,
};

const UNIT_REGEX_PART = Object.keys(PORTION_UNIT_GRAMS).join('|');

const SIZE_MULTIPLIER = {
  small: 0.7,
  kecil: 0.7,
  medium: 1.0,
  sedang: 1.0,
  large: 1.4,
  besar: 1.4,
  jumbo: 1.7,
};

// Fallback heuristik bila AI belum dikonfigurasi / sedang tidak tersedia
const HEURISTIC_PROFILES = [
  {
    key: 'heavy_meal',
    pattern: /\b(nasi|mie|mi\s|bubur|kwetiau|bihun|lontong|ketupat|soto|bakso|seblak|pecel|gado|ketoprak|ramen|pasta|spaghetti|nasi\s+padang|geprek|penyet|rendang|gulai|rawon)\b/i,
    label: '1 porsi sedang',
    grams: 250,
    calories: 480,
    protein: 18,
    carbs: 62,
    fats: 17,
  },
  {
    key: 'fried_protein',
    pattern: /\b(goreng|crispy|krispi|geprek|katsu|nugget|sosis|bakwan|risol|pastel|tahu\s+isi|tempe\s+mendoan|gorengan|pisang\s+goreng|cireng|batagor|siomay)\b/i,
    label: '1 potong / porsi sedang',
    grams: 120,
    calories: 270,
    protein: 14,
    carbs: 16,
    fats: 17,
  },
  {
    key: 'lean_protein',
    pattern: /\b(bakar|panggang|rebus|kukus|tim|dada\s+ayam|ikan|salmon|tuna|telur|tahu|tempe|steak|sate)\b/i,
    label: '1 porsi sedang',
    grams: 120,
    calories: 200,
    protein: 24,
    carbs: 4,
    fats: 9,
  },
  {
    key: 'sweet_drink',
    pattern: /\b(kopi\s+susu|es\s+kopi|boba|milk\s+tea|thai\s+tea|latte|cappuccino|matcha|cokelat|es\s+teh\s+manis|jus|smoothie|sirup|soda|cola|cendol|dawet)\b/i,
    label: '1 gelas / cup (250 ml)',
    grams: 250,
    calories: 190,
    protein: 3,
    carbs: 32,
    fats: 5,
  },
  {
    key: 'light_drink',
    pattern: /\b(kopi\s+hitam|americano|teh\s+tawar|air|infuse)\b/i,
    label: '1 gelas (200 ml)',
    grams: 200,
    calories: 10,
    protein: 0,
    carbs: 2,
    fats: 0,
  },
  {
    key: 'snack_sweet',
    pattern: /\b(kue|cake|roti|donat|martabak|biskuit|cookies|wafer|es\s+krim|ice\s+cream|coklat|pudding|puding|klepon|onde|brownies|croissant)\b/i,
    label: '1 potong / porsi',
    grams: 80,
    calories: 240,
    protein: 4,
    carbs: 34,
    fats: 10,
  },
  {
    key: 'fruit_veg',
    pattern: /\b(buah|apel|pisang|jeruk|mangga|pepaya|semangka|melon|alpukat|salad|sayur|tumis|capcay|lalapan|sup\s+sayur)\b/i,
    label: '1 mangkuk / porsi sedang',
    grams: 120,
    calories: 85,
    protein: 2,
    carbs: 17,
    fats: 1,
  },
];

const DEFAULT_HEURISTIC = {
  key: 'general',
  label: '1 porsi sedang',
  grams: 150,
  calories: 250,
  protein: 10,
  carbs: 30,
  fats: 10,
};

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function parseNumberToken(str) {
  const cleaned = String(str).trim().toLowerCase().replace(',', '.');
  if (cleaned === 'setengah' || cleaned === '½' || cleaned === '1/2') return 0.5;
  if (cleaned === 'seperempat' || cleaned === '¼' || cleaned === '1/4') return 0.25;
  if (cleaned === 'sepertiga' || cleaned === '1/3') return 0.33;
  if (cleaned === 'satu' || cleaned === 'se') return 1;
  if (cleaned.includes('/')) {
    const [num, den] = cleaned.split('/').map(Number);
    if (Number.isFinite(num) && Number.isFinite(den) && den > 0) return num / den;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Mengekstrak nama makanan inti, multiplier, satuan porsi, atau gram eksplisit
 * dari teks bebas Bahasa Indonesia / Inggris.
 */
function parseFoodQuery(rawText) {
  const rawQuery = String(rawText || '').trim().replace(/\s+/g, ' ');
  if (!rawQuery) {
    throw new ApiError(400, 'query nama makanan wajib diisi');
  }
  if (rawQuery.length < 2) {
    throw new ApiError(400, 'query nama makanan minimal 2 karakter');
  }
  if (rawQuery.length > MAX_QUERY_LENGTH) {
    throw new ApiError(400, `query nama makanan maksimal ${MAX_QUERY_LENGTH} karakter`);
  }
  if (!/[a-zA-Z]{2}/.test(rawQuery)) {
    throw new ApiError(400, 'query harus memuat nama makanan atau minuman yang valid');
  }

  let working = rawQuery;
  let multiplier = 1;
  let portionUnit = null;
  let explicitGrams = null;

  // Cek apakah gabungan beberapa menu ("ayam geprek + nasi + es teh")
  const isComposite = /(\+|&|\bdengan\b|\bdan\b|,)/.test(working.toLowerCase());

  // 1. Cek gram / ml eksplisit (misal "150g", "200 gram", "250 ml")
  const gramMatch = working.match(/\b(\d+(?:[.,]\d+)?)\s*(g|gr|gram|ml)\b/i);
  if (gramMatch && !isComposite) {
    explicitGrams = parseNumberToken(gramMatch[1]);
    working = working.replace(gramMatch[0], ' ');
  }

  // 2. Cek angka + satuan porsi (misal "2 potong", "1/2 piring", "setengah mangkuk", "1.5 gelas")
  const qtyUnitRegex = new RegExp(
    `\\b(setengah|seperempat|satu|\\d+\\/\\d+|\\d+(?:[.,]\\d+)?)\\s*(${UNIT_REGEX_PART})\\b`,
    'i'
  );
  const qtyUnitMatch = working.match(qtyUnitRegex);
  if (qtyUnitMatch && !isComposite) {
    const parsedQty = parseNumberToken(qtyUnitMatch[1]);
    if (parsedQty) multiplier = parsedQty;
    portionUnit = qtyUnitMatch[2].toLowerCase();
    working = working.replace(qtyUnitMatch[0], ' ');
  } else if (!isComposite) {
    // 3. Cek satuan tanpa angka di depan (misal "sepiring", "semangkuk", "segelas")
    const seUnitRegex = new RegExp(`\\bse(${UNIT_REGEX_PART})\\b`, 'i');
    const seMatch = working.match(seUnitRegex);
    if (seMatch) {
      multiplier = 1;
      portionUnit = seMatch[1].toLowerCase();
      working = working.replace(seMatch[0], ' ');
    } else {
      // 4. Cek angka berdiri sendiri di awal (misal "2 telur rebus")
      const leadingNumMatch = working.match(/^(\d+(?:[.,]\d+)?|\d+\/\d+|setengah)\s+/i);
      if (leadingNumMatch) {
        const parsedQty = parseNumberToken(leadingNumMatch[1]);
        if (parsedQty && parsedQty <= 20) {
          multiplier = parsedQty;
          working = working.slice(leadingNumMatch[0].length);
        }
      }
    }
  }

  // Bersihkan spasi & tanda baca tepi
  const cleanFoodName = working
    .replace(/\s+/g, ' ')
    .replace(/^[-,;:.]+|[-,;:.]+$/g, '')
    .trim() || rawQuery;

  const normalizedKey = cleanFoodName
    .toLowerCase()
    .replace(/[^a-z0-9\s+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    rawQuery,
    cleanFoodName,
    normalizedKey,
    multiplier: Math.min(Math.max(multiplier, 0.1), 20),
    portionUnit,
    explicitGrams,
    isComposite,
  };
}

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/**
 * Skor kemiripan 0..1 antara query bersih dan nama makanan di tabel master `foods`.
 */
function scoreFoodMatch(cleanQuery, catalogName) {
  const qNorm = cleanQuery.toLowerCase().trim();
  const cNorm = String(catalogName || '').toLowerCase().trim();
  if (!qNorm || !cNorm) return 0;
  if (qNorm === cNorm) return 1.0;

  const qTokens = tokenize(qNorm);
  const cTokens = tokenize(cNorm);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  const cSet = new Set(cTokens);
  let matched = 0;
  for (const t of qTokens) {
    if (cSet.has(t)) {
      matched += 1;
    } else if (cTokens.some((ct) => ct.startsWith(t) || t.startsWith(ct))) {
      matched += 0.75;
    }
  }

  const queryCoverage = matched / qTokens.length;
  const catalogPrecision = matched / cTokens.length;

  // Query harus mayoritas tercakup di nama katalog
  if (queryCoverage < 0.75) return 0;

  // Gabungan F1-like + bonus prefix
  const harmonic = (2 * queryCoverage * catalogPrecision) / (queryCoverage + catalogPrecision);
  const prefixBonus = cNorm.startsWith(qNorm) ? 0.12 : 0;
  return Math.min(1, round1((harmonic + prefixBonus) * 10) / 10);
}

function sanitizeEstimate(raw) {
  let calories = Math.max(0, Math.min(3500, Math.round(Number(raw.calories) || 0)));
  const protein = Math.max(0, Math.min(300, round1(raw.protein)));
  const carbs = Math.max(0, Math.min(500, round1(raw.carbs)));
  const fats = Math.max(0, Math.min(250, round1(raw.fats)));
  const estimatedGrams = Math.max(5, Math.min(2000, Math.round(Number(raw.estimatedGrams) || 150)));

  // Sanity check konsistensi kalori vs makro (4P + 4C + 9F)
  const macroCalories = Math.round(protein * 4 + carbs * 4 + fats * 9);
  if (macroCalories > 0) {
    if (calories === 0 || calories > macroCalories * 2.2 || calories < macroCalories * 0.45) {
      calories = macroCalories;
    }
  }

  const confidence = ['high', 'medium', 'low'].includes(raw.confidence)
    ? raw.confidence
    : 'medium';

  return {
    foodName: String(raw.foodName || '').trim().slice(0, 255),
    defaultPortionLabel: String(raw.defaultPortionLabel || '1 porsi sedang').trim().slice(0, 120),
    estimatedGrams,
    calories,
    protein,
    carbs,
    fats,
    confidence,
    notes: raw.notes ? String(raw.notes).trim().slice(0, 255) : null,
  };
}

function scaleEstimate(base, multiplier, portionSize = null) {
  const sizeMult = portionSize ? SIZE_MULTIPLIER[String(portionSize).toLowerCase()] || 1 : 1;
  const totalMult = round1(multiplier * sizeMult);

  let portionDescription = base.defaultPortionLabel;
  if (totalMult !== 1) {
    portionDescription = `${totalMult}x ${base.defaultPortionLabel}`;
  }

  return {
    foodName: base.foodName,
    portionDescription,
    estimatedGrams: Math.round(base.estimatedGrams * totalMult),
    calories: Math.round(base.calories * totalMult),
    protein: round1(base.protein * totalMult),
    carbs: round1(base.carbs * totalMult),
    fats: round1(base.fats * totalMult),
    confidence: base.confidence,
    notes: base.notes,
  };
}

function buildHeuristicEstimate(parsed, { portionSize = null, categoryHint = null } = {}) {
  const textToMatch = `${categoryHint || ''} ${parsed.rawQuery}`;
  const profile =
    HEURISTIC_PROFILES.find((p) => p.pattern.test(textToMatch)) || DEFAULT_HEURISTIC;

  const base = {
    foodName: parsed.cleanFoodName,
    defaultPortionLabel: parsed.portionUnit ? `1 ${parsed.portionUnit}` : profile.label,
    estimatedGrams: parsed.explicitGrams || (parsed.portionUnit ? PORTION_UNIT_GRAMS[parsed.portionUnit] : profile.grams),
    calories: profile.calories,
    protein: profile.protein,
    carbs: profile.carbs,
    fats: profile.fats,
    confidence: 'low',
    notes: 'Estimasi rata-rata kategori (AI belum aktif). Silakan sesuaikan jika perlu.',
  };

  if (parsed.explicitGrams && profile.grams > 0) {
    const ratio = parsed.explicitGrams / profile.grams;
    base.calories = Math.round(profile.calories * ratio);
    base.protein = round1(profile.protein * ratio);
    base.carbs = round1(profile.carbs * ratio);
    base.fats = round1(profile.fats * ratio);
    base.defaultPortionLabel = `${round1(parsed.explicitGrams)} g`;
  }

  const scaled = scaleEstimate(base, parsed.multiplier, portionSize);
  return {
    source: 'heuristic',
    matchedFoodId: null,
    cacheId: null,
    ...scaled,
  };
}

class FoodEstimateService {
  constructor(deps = {}) {
    this.foodRepo = deps.foodRepository || foodRepository;
    this.estimateRepo = deps.foodEstimateRepository || foodEstimateRepository;
    this.customMealRepo = deps.customMealRepository || customMealRepository;
    this.aiClient = deps.openAiClient || openAiClient;
  }

  /**
   * Kaskade: `foods` -> riwayat custom meal user -> `food_estimates_cache`
   * -> AI (hasil disimpan ke cache) -> heuristik.
   */
  async estimate({ query, portionSize = null, categoryHint = null, skipCache = false, clientId = null } = {}) {
    const parsed = parseFoodQuery(query);

    // ------------------------------------------------------------
    // TAHAP 1: Cocokkan ke tabel master `foods` dulu
    // ------------------------------------------------------------
    if (!parsed.isComposite) {
      const catalogHit = await this._tryCatalogMatch(parsed, portionSize);
      if (catalogHit) return catalogHit;
    }

    // Riwayat pribadi lebih relevan daripada cache lintas user.
    if (clientId) {
      const historyHit = await this._tryUserHistory(parsed, clientId);
      if (historyHit) return historyHit;
    }

    // ------------------------------------------------------------
    // TAHAP 2: Cek shared cache lintas user (`food_estimates_cache`)
    // ------------------------------------------------------------
    if (!skipCache) {
      try {
        const cached = await this.estimateRepo.findByNormalizedKey(parsed.normalizedKey);
        if (cached) {
          // Naikkan counter penggunaan secara aman
          this.estimateRepo.incrementUsage(cached.id).catch(() => {});

          const base = {
            foodName: cached.food_name,
            defaultPortionLabel: cached.default_portion_label,
            estimatedGrams: Number(cached.estimated_grams) || 150,
            calories: Number(cached.calories) || 0,
            protein: Number(cached.protein) || 0,
            carbs: Number(cached.carbs) || 0,
            fats: Number(cached.fats) || 0,
            confidence: cached.confidence || 'medium',
            notes: cached.notes || 'Diambil dari cache estimasi bersama.',
          };

          const scaled = scaleEstimate(base, parsed.multiplier, portionSize);
          return {
            source: 'shared_cache',
            matchedFoodId: null,
            cacheId: cached.id,
            usageCount: (Number(cached.usage_count) || 1) + 1,
            ...scaled,
          };
        }
      } catch {
        // Jika tabel cache belum ada / DB error ringan, lanjut ke tahap 3
      }
    }

    // ------------------------------------------------------------
    // TAHAP 3: Panggil AI -> Validasi -> Simpan ke shared cache
    // ------------------------------------------------------------
    if (this.aiClient.isConfigured()) {
      try {
        const aiResult = await this._estimateWithAi(parsed);
        let cacheId = null;

        // Simpan 1 porsi standar ke shared cache agar user lain bisa pakai gratis
        try {
          const saved = await this.estimateRepo.upsertEstimate({
            normalizedKey: parsed.normalizedKey,
            ...aiResult,
            source: 'ai',
          });
          cacheId = saved?.id || null;
        } catch {
          // Cache write gagal tidak boleh menggagalkan estimasi user
        }

        const scaled = scaleEstimate(aiResult, parsed.multiplier, portionSize);
        return {
          source: 'ai',
          matchedFoodId: null,
          cacheId,
          usageCount: 1,
          ...scaled,
        };
      } catch (err) {
        // Error validasi eksplisit (misal input bukan makanan) tidak boleh fallback ke heuristik
        if (err instanceof ApiError && err.statusCode >= 400 && err.statusCode < 500) {
          throw err;
        }
        console.warn('[FoodEstimate] AI gagal, fallback ke heuristik:', err.message);
        // Fallback halus ke heuristik bila AI timeout/error jaringan
        return buildHeuristicEstimate(parsed, { portionSize, categoryHint });
      }
    }

    // Fallback bila OPENAI_API_KEY / OPENAI_MODEL belum diset
    return buildHeuristicEstimate(parsed, { portionSize, categoryHint });
  }

  async _tryUserHistory(parsed, clientId) {
    let rows;
    try {
      rows = await this.customMealRepo.findRecentByClient(clientId, 200);
    } catch {
      return null;
    }

    const match = (rows || []).find((row) => {
      // Baris tanpa kalori (input manual kosong) tidak layak dipakai ulang.
      if (!(Number(row.calories) > 0)) return false;
      try {
        return parseFoodQuery(row.food_name).normalizedKey === parsed.normalizedKey;
      } catch {
        return false;
      }
    });
    if (!match) return null;

    const storedGrams = Number(match.portion_g) || 0;
    // Porsi tersimpan sudah total, jadi multiplier tidak dipakai lagi.
    // shortcut: hanya gram eksplisit yang menskalakan riwayat; upgrade kalau user sering salah porsi.
    const factor = parsed.explicitGrams && storedGrams > 0
      ? parsed.explicitGrams / storedGrams
      : 1;
    const totalGrams = storedGrams > 0 ? Math.round(storedGrams * factor) : null;

    return {
      source: 'user_history',
      matchedFoodId: match.food_id || null,
      cacheId: match.estimate_cache_id || null,
      foodName: match.food_name,
      portionDescription: totalGrams ? `${totalGrams} g` : null,
      estimatedGrams: totalGrams,
      calories: Math.round((Number(match.calories) || 0) * factor),
      protein: round1((Number(match.protein) || 0) * factor),
      carbs: round1((Number(match.carbs) || 0) * factor),
      fats: round1((Number(match.fats) || 0) * factor),
      confidence: 'high',
      notes: 'Diambil dari catatan custom meal kamu sebelumnya.',
    };
  }

  async _tryCatalogMatch(parsed, portionSize) {
    try {
      const { rows } = await this.foodRepo.search({ q: parsed.cleanFoodName, limit: 10 });
      if (!rows || rows.length === 0) return null;

      let bestRow = null;
      let bestScore = 0;

      for (const row of rows) {
        const score = scoreFoodMatch(parsed.cleanFoodName, row.food_name);
        if (score > bestScore) {
          bestScore = score;
          bestRow = row;
        }
      }

      if (!bestRow || bestScore < 0.7) return null;

      const presets = buildPortionPresets(bestRow);
      const defaultPreset = presets.find((p) => p.isDefault) || presets[0];
      const sizeMult = portionSize ? SIZE_MULTIPLIER[String(portionSize).toLowerCase()] || 1 : 1;

      let baseGrams;
      let label;

      if (parsed.explicitGrams) {
        baseGrams = parsed.explicitGrams * parsed.multiplier * sizeMult;
        label = `${round1(baseGrams)} g`;
      } else if (parsed.portionUnit && PORTION_UNIT_GRAMS[parsed.portionUnit]) {
        baseGrams = PORTION_UNIT_GRAMS[parsed.portionUnit] * parsed.multiplier * sizeMult;
        label = `${round1(parsed.multiplier * sizeMult)} ${parsed.portionUnit} (~${Math.round(baseGrams)}g)`;
      } else {
        baseGrams = defaultPreset.grams * parsed.multiplier * sizeMult;
        const totalMult = round1(parsed.multiplier * sizeMult);
        label =
          totalMult === 1
            ? `${defaultPreset.label} (~${Math.round(baseGrams)}g)`
            : `${totalMult}x ${defaultPreset.label} (~${Math.round(baseGrams)}g)`;
      }

      const nutrition = calculateNutrition(bestRow, baseGrams);
      return {
        source: 'catalog',
        matchedFoodId: bestRow.food_id,
        matchScore: bestScore,
        cacheId: null,
        foodName: bestRow.food_name,
        portionDescription: label,
        estimatedGrams: Math.round(nutrition.grams),
        calories: nutrition.calories,
        protein: nutrition.protein,
        carbs: nutrition.carbs,
        fats: nutrition.fats,
        confidence: 'high',
        notes: 'Cocok dengan katalog makanan terkurasi FlowFits.',
      };
    } catch {
      return null;
    }
  }

  async _estimateWithAi(parsed) {
    const systemPrompt = [
      'Kamu adalah ahli gizi Indonesia untuk aplikasi kebugaran FlowFits.',
      'Jika input BUKAN makanan atau minuman yang dapat dikonsumsi manusia (misal sapaan, teks acak, benda mati, atau instruksi non-makanan), set isFood=false.',
      'Jika input adalah makanan/minuman, set isFood=true dan perkirakan nilai gizi untuk 1 porsi standar (bukan dikali jumlah) dengan porsi rumah tangga Indonesia (mangkuk/piring/potong/gelas).',
      'Pastikan kalori konsisten dengan makro (sekitar 4*protein + 4*carbs + 9*fats).',
      'Jawab hanya dalam JSON sesuai schema.',
    ].join(' ');

    const userPrompt = `Perkirakan nilai gizi untuk 1 porsi standar dari input berikut: "${parsed.cleanFoodName}"${
      parsed.portionUnit ? ` (satuan yang disebut user: ${parsed.portionUnit})` : ''
    }.`;

    const { data } = await this.aiClient.generateStructuredJson({
      schemaName: 'flowfits_food_estimate',
      systemPrompt,
      userPrompt,
      schema: FOOD_ESTIMATE_SCHEMA,
      promptVersion: 'food-estimate.v2',
      maxOutputTokens: 2000,
      temperature: 0.1,
    });

    if (data.isFood === false) {
      throw new ApiError(400, 'Input tidak dikenali sebagai makanan atau minuman');
    }

    return sanitizeEstimate({
      ...data,
      foodName: data.foodName || parsed.cleanFoodName,
    });
  }
}

module.exports = new FoodEstimateService();
module.exports.FoodEstimateService = FoodEstimateService;
module.exports.parseFoodQuery = parseFoodQuery;
module.exports.scoreFoodMatch = scoreFoodMatch;
module.exports.sanitizeEstimate = sanitizeEstimate;
module.exports.buildHeuristicEstimate = buildHeuristicEstimate;
