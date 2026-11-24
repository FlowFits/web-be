const pool = require('../../src/config/database');

const EQUIPMENT_BY_ACCESS = {
  NONE: ['Bodyweight'],
  HOME_BASIC: ['Bodyweight', 'Dumbbell', 'Bands', 'Band'],
  HOME_DUMBBELLS: ['Bodyweight', 'Dumbbell', 'Bands', 'Band', 'Kettlebell'],
  FULL_GYM: null,
};

const LEVELS_BY_EXPERIENCE = {
  BEGINNER: ['Beginner'],
  INTERMEDIATE: ['Beginner', 'Intermediate'],
  ADVANCED: ['Beginner', 'Intermediate', 'Expert'],
};

const POULTRY_MEAT_KEYWORDS = [
  'ayam', 'chicken', 'daging', 'beef', 'sapi', 'kambing', 'lamb', 'mutton',
  'babi', 'pork', 'ham', 'bacon', 'sosis', 'sausage', 'nugget', 'dendeng',
  'rendang', 'sate', 'steak',
];

const FISH_KEYWORDS = [
  'ikan', 'fish', 'salmon', 'tuna', 'udang', 'shrimp', 'prawn', 'cumi',
  'squid', 'seafood', 'kerang', 'shellfish', 'kepiting', 'crab',
];

const EGG_KEYWORDS = ['telur', 'egg'];

const DAIRY_KEYWORDS = [
  'susu', 'milk', 'keju', 'cheese', 'yogurt', 'yoghurt', 'butter',
  'mentega', 'krim', 'cream',
];

const HONEY_KEYWORDS = ['madu', 'honey'];

const NON_HALAL_KEYWORDS = [
  'babi', 'pork', 'ham', 'bacon', 'lard', 'anggur', 'wine', 'beer', 'bir',
  'alcohol', 'alkohol', 'rum', 'vodka', 'whisky', 'brandy',
];

function dietForbiddenKeywords(pattern) {
  if (pattern === 'VEGETARIAN') {
    return [...POULTRY_MEAT_KEYWORDS, ...FISH_KEYWORDS];
  }
  if (pattern === 'VEGAN') {
    return [
      ...POULTRY_MEAT_KEYWORDS,
      ...FISH_KEYWORDS,
      ...EGG_KEYWORDS,
      ...DAIRY_KEYWORDS,
      ...HONEY_KEYWORDS,
    ];
  }
  if (pattern === 'PESCATARIAN') {
    return POULTRY_MEAT_KEYWORDS;
  }
  return [];
}

function normalizeList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map((item) => String(item).trim()).filter(Boolean);
    } catch {
      return value.split(',').map((item) => item.trim()).filter(Boolean);
    }
  }
  return [];
}

// Ambil sampel merata dari awal sampai akhir list secara deterministik
// (menjelajah A-Z tanpa bias awal tabel, sekaligus konsisten antar-pemanggilan).
function spreadOrder(list) {
  if (list.length <= 2) return [...list];
  const result = [];
  const used = new Set();
  // Ambil dengan langkah prima / stride agar tersebar merata dari indeks 0..n-1
  const n = list.length;
  let step = Math.max(1, Math.floor(n / 17));
  while (step > 1 && gcd(step, n) !== 1) step++;
  for (let i = 0; i < n; i++) {
    const idx = (i * step) % n;
    if (!used.has(idx)) {
      used.add(idx);
      result.push(list[idx]);
    }
  }
  return result;
}

function gcd(a, b) {
  let x = a;
  let y = b;
  while (y !== 0) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x;
}

const PRIORITY_BODY_PARTS = [
  'Chest',
  'Lats',
  'Middle Back',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Abdominals',
  'Calves',
  'Lower Back',
];

const FOOD_STRATA = [
  { key: 'carb', pattern: /\b(nasi|oat|kentang|roti|ubi|jagung|singkong|mie|pasta|rice|bread|quinoa)\b/i, weight: 0.22 },
  { key: 'protein', pattern: /\b(ayam|telur|ikan|tempe|tahu|daging|sapi|tuna|salmon|udang|chicken|egg|beef|fish|tofu)\b/i, weight: 0.30 },
  { key: 'veg', pattern: /\b(sayur|bayam|brokoli|kangkung|wortel|tumis|sup|capcay|salad|buncis|spinach|broccoli)\b/i, weight: 0.16 },
  { key: 'fruit_dairy', pattern: /\b(pisang|apel|pepaya|alpukat|jeruk|mangga|semangka|susu|yogurt|kacang|buah|banana|apple|milk)\b/i, weight: 0.18 },
];

class CatalogRepository {
  async getPersonalization(clientId) {
    const [rows] = await pool.execute(
      'SELECT * FROM v_client_personalization WHERE user_id = ?',
      [clientId]
    );
    return rows[0] || null;
  }

  async getExercises({ equipmentAccess = null, experienceLevel = null, injuries = [], limit = 60 } = {}) {
    const where = [];
    const params = [];

    const equipment = EQUIPMENT_BY_ACCESS[equipmentAccess];
    if (equipment) {
      where.push(`equipment IN (${equipment.map(() => '?').join(', ')})`);
      params.push(...equipment);
    }

    const levels = LEVELS_BY_EXPERIENCE[experienceLevel];
    if (levels) {
      where.push(`level IN (${levels.map(() => '?').join(', ')})`);
      params.push(...levels);
    }

    const injuryText = normalizeList(injuries).join(' ').toLowerCase();
    if (/knee|lutut/.test(injuryText)) {
      where.push(`exercise_name NOT LIKE '%jump%'`);
      where.push(`exercise_name NOT LIKE '%lunge%'`);
      where.push(`exercise_name NOT LIKE '%box jump%'`);
    }
    if (/back|punggung|spine|belakang/.test(injuryText)) {
      where.push(`exercise_name NOT LIKE '%deadlift%'`);
      where.push(`exercise_name NOT LIKE '%good morning%'`);
      where.push(`exercise_name NOT LIKE '%barbell row%'`);
    }
    if (/shoulder|bahu/.test(injuryText)) {
      where.push(`exercise_name NOT LIKE '%overhead press%'`);
      where.push(`exercise_name NOT LIKE '%upright row%'`);
    }

    const sql = `
      SELECT exercise_id, exercise_name, body_part, equipment, level, exercise_type, description
        FROM exercises
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY exercise_id ASC`;

    const [rows] = await pool.execute(sql, params);

    // Kelompokkan per body part & sebar merata tiap bucket agar semua otot utama
    // (Chest, Back/Lats, Legs, Shoulders, Arms, Core) terwakili seimbang & deterministik.
    const groups = new Map();
    for (const row of rows) {
      const key = row.body_part || 'OTHER';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }

    const orderedKeys = [
      ...PRIORITY_BODY_PARTS.filter((bp) => groups.has(bp)),
      ...[...groups.keys()].filter((bp) => !PRIORITY_BODY_PARTS.includes(bp)),
    ];

    const buckets = orderedKeys.map((k) => spreadOrder(groups.get(k)));
    const targetLimit = Math.max(1, Number(limit) || 60);
    const picked = [];
    let added = true;
    while (added && picked.length < targetLimit) {
      added = false;
      for (const bucket of buckets) {
        if (bucket.length > 0 && picked.length < targetLimit) {
          picked.push(bucket.shift());
          added = true;
        }
      }
    }

    return picked.map((row) => ({
      exerciseId: row.exercise_id,
      exerciseName: row.exercise_name,
      bodyPart: row.body_part,
      equipment: row.equipment,
      level: row.level,
      exerciseType: row.exercise_type,
      description: row.description || null,
    }));
  }

  async getFoods({
    dietaryPattern = 'OMNIVORE',
    halalRequired = false,
    allergies = [],
    intolerances = [],
    dislikes = [],
    limit = 80,
  } = {}) {
    const where = [];
    const params = [];

    const banned = [
      ...normalizeList(allergies),
      ...normalizeList(intolerances),
      ...normalizeList(dislikes),
    ].map((item) => item.toLowerCase()).filter(Boolean);

    for (const term of banned) {
      where.push('LOWER(food_name) NOT LIKE ?');
      params.push(`%${term}%`);
    }

    if (halalRequired) {
      for (const term of NON_HALAL_KEYWORDS) {
        where.push('LOWER(food_name) NOT LIKE ?');
        params.push(`%${term}%`);
      }
    }

    const pattern = String(dietaryPattern || 'OMNIVORE').toUpperCase();
    const forbidden = dietForbiddenKeywords(pattern);
    for (const term of forbidden) {
      where.push('LOWER(food_name) NOT LIKE ?');
      params.push(`%${term}%`);
    }

    const sql = `
      SELECT food_id, food_name, menu_type,
             calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
        FROM foods
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY food_id ASC`;

    const [rows] = await pool.execute(sql, params);
    const targetLimit = Math.max(1, Number(limit) || 80);

    // Stratified sampling deterministik lintas karbo, protein, sayur, buah/susu, & umum
    // sehingga seluruh 1.393 menu (A-Z, Indonesia & International) ikut tereksplor.
    const pickedMap = new Map();
    const addSome = (candidates, count) => {
      for (const row of spreadOrder(candidates)) {
        if (pickedMap.size >= targetLimit || count <= 0) break;
        if (!pickedMap.has(row.food_id)) {
          pickedMap.set(row.food_id, row);
          count--;
        }
      }
    };

    for (const stratum of FOOD_STRATA) {
      const quota = Math.max(2, Math.round(targetLimit * stratum.weight));
      const matched = rows.filter((r) => stratum.pattern.test(r.food_name || ''));
      addSome(matched, quota);
    }

    // Sisipkan porsi menu INTERNATIONAL bila tersedia
    const international = rows.filter((r) => r.menu_type === 'INTERNATIONAL');
    addSome(international, Math.max(2, Math.round(targetLimit * 0.14)));

    // Lengkapi sisa slot dengan sampel acak dari seluruh makanan lolos filter
    if (pickedMap.size < targetLimit) {
      addSome(rows, targetLimit - pickedMap.size);
    }

    return [...pickedMap.values()].map((row) => ({
      foodId: row.food_id,
      foodName: row.food_name,
      menuType: row.menu_type,
      per100g: {
        calories: Number(row.calories_per_100g),
        proteinG: Number(row.protein_g_per_100g),
        fatG: Number(row.fat_g_per_100g),
        carbsG: Number(row.carbs_g_per_100g),
      },
    }));
  }

  async findExercisesByIds(ids) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const [rows] = await pool.execute(
      `SELECT exercise_id, exercise_name, body_part, equipment, level, exercise_type
         FROM exercises WHERE exercise_id IN (${placeholders})`,
      ids
    );
    return rows;
  }

  async findFoodsByIds(ids) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const [rows] = await pool.execute(
      `SELECT food_id, food_name, menu_type,
              calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
         FROM foods WHERE food_id IN (${placeholders})`,
      ids
    );
    return rows;
  }
}

module.exports = new CatalogRepository();
module.exports.normalizeList = normalizeList;
