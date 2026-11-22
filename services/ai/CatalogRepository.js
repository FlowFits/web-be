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
       ORDER BY FIELD(body_part, 'Chest','Back','Quadriceps','Hamstrings','Glutes','Shoulders','Biceps','Triceps','Abdominals','Calves'), exercise_id
       LIMIT ?`;

    const fetchLimit = Math.max(Number(limit) * 4, 200);
    const [rows] = await pool.execute(sql, [...params, fetchLimit]);

    // Ambil secara round-robin per body part supaya semua kelompok otot
    // terwakili, bukan hanya body part yang ID-nya paling kecil.
    const groups = new Map();
    for (const row of rows) {
      const key = row.body_part || 'OTHER';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }

    const picked = [];
    const buckets = [...groups.values()];
    let added = true;
    while (added && picked.length < Number(limit)) {
      added = false;
      for (const bucket of buckets) {
        if (bucket.length > 0 && picked.length < Number(limit)) {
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
       ORDER BY menu_type, food_id
       LIMIT ?`;

    const fetchLimit = Math.max(Number(limit) * 3, 240);
    const [rows] = await pool.execute(sql, [...params, fetchLimit]);

    // Round-robin Indonesia/internasional supaya variasi menu seimbang.
    const groups = new Map();
    for (const row of rows) {
      const key = row.menu_type || 'OTHER';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }

    const picked = [];
    const buckets = [...groups.values()];
    let added = true;
    while (added && picked.length < Number(limit)) {
      added = false;
      for (const bucket of buckets) {
        if (bucket.length > 0 && picked.length < Number(limit)) {
          picked.push(bucket.shift());
          added = true;
        }
      }
    }

    return picked.map((row) => ({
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
