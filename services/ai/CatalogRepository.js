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

// Hash deterministik sederhana untuk rotasi katalog antar-minggu & antar-klien.
function hashSeed(input) {
  const text = String(input ?? '');
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Ambil sampel merata dari awal sampai akhir list secara deterministik
// dengan offset rotasi berbasis seed (weekNumber + clientId) agar tiap minggu
// mengeksplorasi bagian katalog yang berbeda.
function spreadOrder(list, seed = 0) {
  if (list.length <= 2) return [...list];
  const result = [];
  const used = new Set();
  const n = list.length;
  const start = Math.abs(Number(seed) || 0) % n;
  let step = Math.max(1, Math.floor(n / 17) + (Math.abs(Number(seed) || 0) % 7));
  while (step > 1 && gcd(step, n) !== 1) step++;
  for (let i = 0; i < n; i++) {
    const idx = (start + i * step) % n;
    if (!used.has(idx)) {
      used.add(idx);
      result.push(list[idx]);
    }
  }
  return result;
}

// Prioritaskan item yang belum dipakai di minggu sebelumnya, lalu taruh item lama
// di akhir sebagai fallback jika kandidat terbatas.
function prioritizeFresh(list, nameGetter, avoidSet, seed = 0) {
  if (!avoidSet || avoidSet.size === 0) return spreadOrder(list, seed);
  const fresh = [];
  const repeated = [];
  for (const item of list) {
    const key = String(nameGetter(item) || '').trim().toLowerCase();
    if (avoidSet.has(key)) repeated.push(item);
    else fresh.push(item);
  }
  return [...spreadOrder(fresh, seed), ...spreadOrder(repeated, seed + 1)];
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

  async getRecentPlanItemNames(clientId) {
    try {
      const [plans] = await pool.execute(
        `SELECT id FROM weekly_plans
          WHERE client_id = ?
          ORDER BY week_number DESC, created_at DESC
          LIMIT 1`,
        [clientId]
      );
      if (!plans.length) return { exercises: [], foods: [] };
      const planId = plans[0].id;

      const [[exRows], [mealRows]] = await Promise.all([
        pool.execute(
          `SELECT DISTINCT wi.exercise_name
             FROM workout_items wi
             JOIN workout_plans wp ON wp.id = wi.workout_plan_id
            WHERE wp.weekly_plan_id = ?`,
          [planId]
        ),
        pool.execute(
          `SELECT DISTINCT mi.food_name
             FROM meal_items mi
             JOIN meal_plans mp ON mp.id = mi.meal_plan_id
            WHERE mp.weekly_plan_id = ?`,
          [planId]
        ),
      ]);

      return {
        exercises: exRows.map((r) => r.exercise_name).filter(Boolean),
        foods: mealRows.map((r) => r.food_name).filter(Boolean),
      };
    } catch {
      return { exercises: [], foods: [] };
    }
  }

  async getExercises({
    equipmentAccess = null,
    experienceLevel = null,
    injuries = [],
    limit = 60,
    rotationSeed = 0,
    avoidNames = [],
  } = {}) {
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

    const avoidSet = new Set(
      (avoidNames || []).map((n) => String(n || '').trim().toLowerCase()).filter(Boolean)
    );
    const seedNum = typeof rotationSeed === 'number' ? rotationSeed : hashSeed(rotationSeed);
    const buckets = orderedKeys.map((k, idx) =>
      prioritizeFresh(groups.get(k), (r) => r.exercise_name, avoidSet, seedNum + idx * 13)
    );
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
    rotationSeed = 0,
    avoidNames = [],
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
    // dengan rotasi per minggu & deprioritas menu minggu lalu agar variasi terjaga.
    const avoidSet = new Set(
      (avoidNames || []).map((n) => String(n || '').trim().toLowerCase()).filter(Boolean)
    );
    const seedNum = typeof rotationSeed === 'number' ? rotationSeed : hashSeed(rotationSeed);
    let strataIdx = 0;
    const pickedMap = new Map();
    const addSome = (candidates, count) => {
      strataIdx++;
      for (const row of prioritizeFresh(candidates, (r) => r.food_name, avoidSet, seedNum + strataIdx * 19)) {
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
