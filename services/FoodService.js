const foodRepository = require('../repositories/FoodRepository');
const { ApiError } = require('../middleware/errorHandler');

const VALID_MENU_TYPES = new Set(['INDONESIA', 'INTERNATIONAL']);

// Preset porsi rumah tangga (URT) agar user tidak perlu menimbang per 100g.
const PORTION_RULES = [
  {
    pattern: /\b(abon|sambal|saus|sauce|kecap|mayo|mayonnaise|selai|jam|madu|honey|gula|sugar|mentega|butter|margarin|minyak|oil|krimer|bumbu|terasi|petis|garam)\b/i,
    presets: [
      { key: '1_sdm', label: '1 sendok makan', grams: 15, isDefault: true },
      { key: '2_sdm', label: '2 sendok makan', grams: 30 },
      { key: 'small', label: '1 porsi kecil', grams: 50 },
    ],
  },
  {
    pattern: /\b(susu|milk|jus|juice|kopi|coffee|teh|tea|sirup|syrup|minuman|drink|smoothie|shake|yogurt|yoghurt|es\s|dawet|cendol|bajigur|bandrek|wedang|soda|cola|latte|cappuccino)\b/i,
    presets: [
      { key: 'small_glass', label: '1 gelas kecil (150 ml)', grams: 150 },
      { key: 'medium_glass', label: '1 gelas standar (200 ml)', grams: 200, isDefault: true },
      { key: 'large_glass', label: '1 gelas besar / botol (300 ml)', grams: 300 },
    ],
  },
  {
    pattern: /\b(telur|egg)\b/i,
    presets: [
      { key: '1_butir', label: '1 butir sedang', grams: 55, isDefault: true },
      { key: '2_butir', label: '2 butir sedang', grams: 110 },
      { key: '3_butir', label: '3 butir sedang', grams: 165 },
    ],
  },
  {
    pattern: /\b(nasi|rice|bubur|porridge|mie|mi\s|noodle|kwetiau|bihun|pasta|spaghetti|makaroni|macaroni|lontong|ketupat|oat|oatmeal|soto|bakso|rawon|gulai|sop|sup|soup|sayur\s+asem|sayur\s+lodeh|curry|ramen|salad|bowl|gado-gado|pecel|ketoprak)\b/i,
    presets: [
      { key: 'small', label: '1 porsi kecil / ½ mangkuk', grams: 100 },
      { key: 'medium', label: '1 porsi sedang / 1 mangkuk', grams: 150, isDefault: true },
      { key: 'large', label: '1 piring penuh', grams: 200 },
    ],
  },
  {
    pattern: /\b(ayam|chicken|daging|sapi|beef|kambing|lamb|bebek|duck|ikan|fish|lele|tuna|salmon|tongkol|cakalang|bandeng|gurame|udang|shrimp|cumi|squid|tempe|tahu|tofu|rendang|empal|steak|sate|satay|bakwan|perkedel|nugget|sosis|sausage|burger|sandwich|roti|bread|pizza)\b/i,
    presets: [
      { key: 'small', label: '1 potong kecil', grams: 50 },
      { key: 'medium', label: '1 potong sedang', grams: 100, isDefault: true },
      { key: 'large', label: '1 porsi besar', grams: 150 },
    ],
  },
  {
    pattern: /\b(apel|apple|pisang|banana|jeruk|orange|mangga|mango|pepaya|papaya|semangka|watermelon|melon|alpukat|avocado|anggur|grape|pir|pear|jambu|guava|nanas|pineapple|salak|sawo|rambutan|duku|kelengkeng|stroberi|strawberry|kiwi|buah|fruit)\b/i,
    presets: [
      { key: 'small', label: '1 porsi kecil / ½ buah', grams: 75 },
      { key: 'medium', label: '1 buah / porsi sedang', grams: 100, isDefault: true },
      { key: 'large', label: '1 porsi besar', grams: 150 },
    ],
  },
];

const DEFAULT_PRESETS = [
  { key: 'half', label: '½ porsi', grams: 50 },
  { key: 'standard', label: '1 porsi standar', grams: 100, isDefault: true },
  { key: 'large', label: '1½ porsi', grams: 150 },
  { key: 'double', label: '2 porsi', grams: 200 },
];

function round1(val) {
  return Math.round((Number(val) || 0) * 10) / 10;
}

function calculateNutrition(food, grams) {
  const safeGrams = Number(grams);
  if (!Number.isFinite(safeGrams) || safeGrams <= 0) {
    throw new ApiError(400, 'grams harus berupa angka lebih dari 0');
  }
  const factor = safeGrams / 100;
  return {
    grams: round1(safeGrams),
    calories: Math.round((Number(food.calories_per_100g) || 0) * factor),
    protein: round1((Number(food.protein_g_per_100g) || 0) * factor),
    fats: round1((Number(food.fat_g_per_100g) || 0) * factor),
    carbs: round1((Number(food.carbs_g_per_100g) || 0) * factor),
  };
}

function buildPortionPresets(food) {
  const matchedRule = PORTION_RULES.find((rule) => rule.pattern.test(food.food_name || ''));
  const rawPresets = matchedRule ? matchedRule.presets : DEFAULT_PRESETS;

  return rawPresets.map((preset) => {
    const nutrition = calculateNutrition(food, preset.grams);
    return {
      key: preset.key,
      label: preset.label,
      isDefault: Boolean(preset.isDefault),
      ...nutrition,
    };
  });
}

const FOOD_NUMERIC_FIELDS = [
  { key: 'caloriesPer100g', max: 99999.99 },
  { key: 'proteinGPer100g', max: 9999.99 },
  { key: 'fatGPer100g', max: 9999.99 },
  { key: 'carbsGPer100g', max: 9999.99 },
];

function normalizeFoodPayload(input, { partial = false } = {}) {
  const data = input || {};
  const result = {};

  if (!partial || data.foodName !== undefined) {
    const foodName = String(data.foodName ?? '').trim();
    if (!foodName) throw new ApiError(400, 'foodName wajib diisi');
    if (foodName.length > 255) throw new ApiError(400, 'foodName maksimal 255 karakter');
    result.foodName = foodName;
  }

  if (!partial || data.menuType !== undefined) {
    const menuType = String(data.menuType ?? '').trim().toUpperCase();
    if (!VALID_MENU_TYPES.has(menuType)) {
      throw new ApiError(400, 'menuType harus INDONESIA atau INTERNATIONAL');
    }
    result.menuType = menuType;
  }

  for (const { key, max } of FOOD_NUMERIC_FIELDS) {
    if (data[key] === undefined || data[key] === null || data[key] === '') {
      if (partial) continue;
      result[key] = 0;
      continue;
    }
    const value = Number(data[key]);
    if (!Number.isFinite(value) || value < 0) {
      throw new ApiError(400, `${key} harus berupa angka >= 0`);
    }
    if (value > max) {
      throw new ApiError(400, `${key} maksimal ${max}`);
    }
    result[key] = Math.round(value * 100) / 100;
  }

  return result;
}

function formatFood(row, requestedGrams = null) {
  const portionPresets = buildPortionPresets(row);
  const defaultPortion = portionPresets.find((p) => p.isDefault) || portionPresets[0];

  const formatted = {
    foodId: row.food_id,
    foodName: row.food_name,
    menuType: row.menu_type,
    per100g: {
      calories: round1(row.calories_per_100g),
      protein: round1(row.protein_g_per_100g),
      fats: round1(row.fat_g_per_100g),
      carbs: round1(row.carbs_g_per_100g),
    },
    defaultPortion,
    portionPresets,
  };

  if (requestedGrams !== null && requestedGrams !== undefined && requestedGrams !== '') {
    formatted.computed = calculateNutrition(row, requestedGrams);
  }

  return formatted;
}

class FoodService {
  async search({ q = '', menuType = null, limit = 20, offset = 0, grams = null } = {}) {
    let normalizedMenuType = null;
    if (menuType !== null && menuType !== undefined && String(menuType).trim() !== '') {
      normalizedMenuType = String(menuType).trim().toUpperCase();
      if (!VALID_MENU_TYPES.has(normalizedMenuType)) {
        throw new ApiError(400, 'menuType harus INDONESIA atau INTERNATIONAL');
      }
    }

    if (grams !== null && grams !== undefined && grams !== '') {
      const parsedGrams = Number(grams);
      if (!Number.isFinite(parsedGrams) || parsedGrams <= 0) {
        throw new ApiError(400, 'grams harus berupa angka lebih dari 0');
      }
    }

    const result = await foodRepository.search({
      q,
      menuType: normalizedMenuType,
      limit,
      offset,
    });

    return {
      foods: result.rows.map((row) => formatFood(row, grams)),
      pagination: {
        total: result.total,
        limit: result.limit,
        offset: result.offset,
      },
    };
  }

  async getById(foodId, grams = null) {
    if (!foodId || !String(foodId).trim()) {
      throw new ApiError(400, 'foodId wajib diisi');
    }
    const row = await foodRepository.findById(String(foodId).trim());
    if (!row) {
      throw new ApiError(404, 'Makanan tidak ditemukan di katalog');
    }
    return formatFood(row, grams);
  }

  async create(payload = {}) {
    const data = normalizeFoodPayload(payload);

    const duplicate = await foodRepository.findByMenuAndName(data.menuType, data.foodName);
    if (duplicate) {
      throw new ApiError(
        409,
        'Makanan dengan nama tersebut sudah ada pada kategori menu ini'
      );
    }

    let created = null;
    let lastError = null;
    for (let attempt = 0; attempt < 3 && !created; attempt += 1) {
      const foodId = await foodRepository.nextFoodId(data.menuType);
      try {
        created = await foodRepository.create({ foodId, ...data });
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;
        lastError = err;
        const duplicateNow = await foodRepository.findByMenuAndName(data.menuType, data.foodName);
        if (duplicateNow) {
          throw new ApiError(
            409,
            'Makanan dengan nama tersebut sudah ada pada kategori menu ini'
          );
        }
      }
    }

    if (!created) {
      if (lastError) throw lastError;
      throw new ApiError(409, 'Gagal membuat ID makanan unik, silakan coba lagi');
    }
    return formatFood(created);
  }

  async update(foodId, payload = {}) {
    const id = String(foodId || '').trim();
    if (!id) throw new ApiError(400, 'foodId wajib diisi');

    const existing = await foodRepository.findById(id);
    if (!existing) throw new ApiError(404, 'Makanan tidak ditemukan di katalog');

    const data = normalizeFoodPayload(payload, { partial: true });
    if (Object.keys(data).length === 0) {
      throw new ApiError(400, 'Minimal satu field harus diisi');
    }

    const nextMenuType = data.menuType ?? existing.menu_type;
    const nextName = data.foodName ?? existing.food_name;
    const duplicate = await foodRepository.findByMenuAndName(nextMenuType, nextName);
    if (duplicate && duplicate.food_id !== id) {
      throw new ApiError(
        409,
        'Makanan dengan nama tersebut sudah ada pada kategori menu ini'
      );
    }

    const updated = await foodRepository.update(id, data);
    return formatFood(updated);
  }

  async delete(foodId) {
    const id = String(foodId || '').trim();
    if (!id) throw new ApiError(400, 'foodId wajib diisi');

    const existing = await foodRepository.findById(id);
    if (!existing) throw new ApiError(404, 'Makanan tidak ditemukan di katalog');

    await foodRepository.delete(id);
  }

  /**
   * Menghitung nutrisi custom meal dari katalog foods menggunakan:
   * - portionKey (preset rumah tangga, misal 'medium', '1_butir', '1_sdm')
   * - atau grams eksplisit
   * - opsional dikali servings (default 1, misal 0.5, 1.5, 2)
   */
  async resolveCustomMealFromCatalog({ foodId, portionKey = null, grams = null, servings = 1 }) {
    const safeServings = Number(servings ?? 1);
    if (!Number.isFinite(safeServings) || safeServings <= 0 || safeServings > 20) {
      throw new ApiError(400, 'servings harus berupa angka antara 0.1 sampai 20');
    }

    const row = await foodRepository.findById(String(foodId).trim());
    if (!row) {
      throw new ApiError(404, 'Makanan tidak ditemukan di katalog');
    }

    const presets = buildPortionPresets(row);
    let baseGrams;
    let portionDescription;

    if (grams !== null && grams !== undefined && grams !== '') {
      const parsedGrams = Number(grams);
      if (!Number.isFinite(parsedGrams) || parsedGrams <= 0) {
        throw new ApiError(400, 'grams harus berupa angka lebih dari 0');
      }
      baseGrams = parsedGrams * safeServings;
      portionDescription = `${round1(baseGrams)} g`;
    } else {
      const chosen = portionKey
        ? presets.find((p) => p.key === portionKey)
        : presets.find((p) => p.isDefault) || presets[0];

      if (portionKey && !chosen) {
        throw new ApiError(
          400,
          `portionKey '${portionKey}' tidak valid. Pilihan: ${presets.map((p) => p.key).join(', ')}`
        );
      }

      baseGrams = chosen.grams * safeServings;
      portionDescription =
        safeServings === 1
          ? `${chosen.label} (~${round1(baseGrams)}g)`
          : `${round1(safeServings)}x ${chosen.label} (~${round1(baseGrams)}g)`;
    }

    const nutrition = calculateNutrition(row, baseGrams);

    return {
      foodId: row.food_id,
      foodName: row.food_name,
      portionDescription,
      ...nutrition,
    };
  }
}

module.exports = new FoodService();
module.exports.calculateNutrition = calculateNutrition;
module.exports.buildPortionPresets = buildPortionPresets;
module.exports.formatFood = formatFood;
