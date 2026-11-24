const { ApiError } = require('../../middleware/errorHandler');
const { DAYS, MEAL_CATEGORIES } = require('./WeeklyPlanSchema');
const { normalizeList } = require('./CatalogRepository');
const { normalizeWorkoutDays } = require('../../src/utils/workoutSchedule');

const ALLERGY_TRANSLATIONS = {
  peanut: ['peanut', 'kacang'],
  peanuts: ['peanut', 'kacang'],
  seafood: ['seafood', 'ikan', 'fish', 'udang', 'shrimp', 'cumi', 'squid', 'kerang', 'shellfish'],
  shrimp: ['shrimp', 'udang'],
  milk: ['milk', 'susu', 'dairy', 'keju', 'cheese', 'yogurt'],
  dairy: ['milk', 'susu', 'dairy', 'keju', 'cheese', 'yogurt'],
  egg: ['egg', 'telur'],
  eggs: ['egg', 'telur'],
  gluten: ['gluten', 'gandum', 'wheat', 'roti', 'bread', 'mie', 'noodle'],
  soy: ['soy', 'kedelai', 'tahu', 'tempe'],
  nuts: ['nut', 'kacang', 'almond', 'cashew', 'walnut'],
};

const NON_HALAL_KEYWORDS = [
  'babi', 'pork', 'ham', 'bacon', 'lard', 'anggur', 'wine', 'beer', 'bir',
  'alcohol', 'alkohol', 'rum', 'vodka', 'whisky', 'brandy',
];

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

class PlanValidator {
  constructor() {
    this.allergyTerms = [];
  }

  buildBannedTerms(personalization) {
    const raw = [
      ...normalizeList(personalization?.allergies),
      ...normalizeList(personalization?.food_intolerances),
      ...normalizeList(personalization?.food_dislikes),
    ];

    const terms = new Set();
    for (const item of raw) {
      const key = String(item).toLowerCase().trim();
      if (!key) continue;
      terms.add(key);
      for (const [needle, translations] of Object.entries(ALLERGY_TRANSLATIONS)) {
        if (key.includes(needle)) {
          translations.forEach((translation) => terms.add(translation));
        }
      }
    }
    return [...terms];
  }

  assertUniqueDays(schedule, label) {
    if (!Array.isArray(schedule)) {
      throw new ApiError(422, `${label} harus berupa array`);
    }
    if (schedule.length !== 7) {
      throw new ApiError(422, `${label} harus berisi tepat 7 hari, diterima ${schedule.length}`);
    }
    const seen = new Set();
    for (const entry of schedule) {
      const day = String(entry?.day || '').toUpperCase();
      if (!DAYS.includes(day)) {
        throw new ApiError(422, `${label} berisi hari tidak valid: ${entry?.day}`);
      }
      if (seen.has(day)) {
        throw new ApiError(422, `${label} berisi hari duplikat: ${day}`);
      }
      seen.add(day);
    }
    for (const day of DAYS) {
      if (!seen.has(day)) {
        throw new ApiError(422, `${label} tidak memiliki hari ${day}`);
      }
    }
  }

  containsBannedTerm(foodName, terms) {
    const name = String(foodName || '').toLowerCase();
    return terms.find((term) => name.includes(term)) || null;
  }

  /**
   * AI kadang menghasilkan porsi terlalu kecil sehingga total kalori jauh dari
   * target. Daripada langsung menggagalkan seluruh plan, skala porsi secara
   * proporsional lalu fine-tune item dengan kalori terpadat.
   */
  scaleMealItemsToCalories(items, targetCalories) {
    if (!items.length || !(targetCalories > 0)) return items;

    const total = items.reduce((sum, item) => sum + item.calories, 0);
    if (total <= 0) return items;

    const ratio = targetCalories / total;
    const scaled = items.map((item) => {
      const basePortion = Math.max(item.portionG, 1);
      const newPortion = Math.min(1500, Math.max(5, Math.round(basePortion * ratio)));
      const factor = newPortion / basePortion;
      return {
        ...item,
        portionG: newPortion,
        portionDescription: `${newPortion} g ${item.foodName}`,
        calories: Math.round(item.calories * factor),
        protein: Math.round(item.protein * factor),
        carbs: Math.round(item.carbs * factor),
        fats: Math.round(item.fats * factor),
      };
    });

    const tolerance = targetCalories * 0.1;
    let newTotal = scaled.reduce((sum, item) => sum + item.calories, 0);
    if (Math.abs(newTotal - targetCalories) <= tolerance) {
      return scaled;
    }

    // Fine-tune: tambah/kurangi gram pada item dengan kalori per gram tertinggi.
    const candidates = scaled
      .map((item, index) => ({
        index,
        density: item.calories / Math.max(item.portionG, 1),
      }))
      .filter((entry) => entry.density > 0)
      .sort((a, b) => b.density - a.density);

    for (const { index } of candidates) {
      const item = scaled[index];
      const density = item.calories / Math.max(item.portionG, 1);
      if (density <= 0) continue;

      const remaining = targetCalories - newTotal;
      if (Math.abs(remaining) <= tolerance) break;

      const deltaGrams = Math.round(remaining / density);
      const newPortion = Math.min(1500, Math.max(5, item.portionG + deltaGrams));
      if (newPortion === item.portionG) continue;

      const factor = newPortion / item.portionG;
      scaled[index] = {
        ...item,
        portionG: newPortion,
        portionDescription: `${newPortion} g ${item.foodName}`,
        calories: Math.round(item.calories * factor),
        protein: Math.round(item.protein * factor),
        carbs: Math.round(item.carbs * factor),
        fats: Math.round(item.fats * factor),
      };
      newTotal = scaled.reduce((sum, entry) => sum + entry.calories, 0);
    }

    return scaled;
  }

  validate({
    plan,
    exerciseMap,
    foodMap,
    personalization,
    nutritionTargets,
  }) {
    if (!plan || typeof plan !== 'object') {
      throw new ApiError(422, 'Output AI bukan objek plan yang valid');
    }

    this.assertUniqueDays(plan.workout_schedule, 'workout_schedule');
    this.assertUniqueDays(plan.meal_schedule, 'meal_schedule');

    const explicitWorkoutDays = normalizeWorkoutDays(personalization?.workout_days);

    const bannedTerms = this.buildBannedTerms(personalization);
    const halalRequired = Boolean(personalization?.halal_required);
    const dietaryPattern = String(personalization?.dietary_pattern || 'OMNIVORE').toUpperCase();

    const workouts = [];
    for (const dayEntry of plan.workout_schedule) {
      const day = String(dayEntry.day).toUpperCase();
      const items = [];

      for (const item of dayEntry.items || []) {
        const exerciseId = String(item.exercise_id || '').trim();
        const exercise = exerciseMap.get(exerciseId);
        if (!exercise) {
          throw new ApiError(422, `exercise_id tidak ada di katalog: ${exerciseId}`);
        }

        const sets = Number(item.sets);
        const reps = Number(item.reps);
        const restSeconds = Number(item.rest_seconds);

        if (!Number.isInteger(sets) || sets < 1 || sets > 10) {
          throw new ApiError(422, `sets tidak valid untuk ${exerciseId}: ${item.sets}`);
        }
        if (!Number.isInteger(reps) || reps < 1 || reps > 50) {
          throw new ApiError(422, `reps tidak valid untuk ${exerciseId}: ${item.reps}`);
        }
        if (!Number.isInteger(restSeconds) || restSeconds < 0 || restSeconds > 300) {
          throw new ApiError(422, `rest_seconds tidak valid untuk ${exerciseId}: ${item.rest_seconds}`);
        }

        items.push({
          exerciseId,
          exerciseName: exercise.exercise_name || exercise.exerciseName,
          sets,
          reps,
          restSeconds,
          notes: item.notes ? String(item.notes).slice(0, 500) : null,
          orderIndex: items.length,
        });
      }

      if (explicitWorkoutDays.length > 0) {
        const isWorkoutDay = explicitWorkoutDays.includes(day);
        if (!isWorkoutDay && items.length > 0) {
          throw new ApiError(
            422,
            `Hari ${day} bukan hari latihan sesuai jadwal klien, items harus kosong`
          );
        }
        if (isWorkoutDay && items.length === 0) {
          throw new ApiError(
            422,
            `Hari ${day} adalah hari latihan sesuai jadwal klien, items tidak boleh kosong`
          );
        }
      }

      workouts.push({
        day,
        title: String(dayEntry.title || (items.length ? `Day - ${day}` : 'Rest')).slice(0, 255),
        items,
      });
    }

    const meals = [];
    for (const dayEntry of plan.meal_schedule) {
      const day = String(dayEntry.day).toUpperCase();
      const targetCalories = Number(dayEntry.target_calories);
      const targetProtein = Number(dayEntry.target_protein_g);
      const targetCarbs = Number(dayEntry.target_carbs_g);
      const targetFats = Number(dayEntry.target_fats_g);

      if (!Number.isFinite(targetCalories) || targetCalories <= 0) {
        throw new ApiError(422, `target_calories tidak valid untuk ${day}`);
      }

      const items = [];

      for (const item of dayEntry.items || []) {
        const foodId = String(item.food_id || '').trim();
        const food = foodMap.get(foodId);
        if (!food) {
          throw new ApiError(422, `food_id tidak ada di katalog: ${foodId}`);
        }

        const mealCategory = String(item.meal_category || '').toUpperCase();
        if (!MEAL_CATEGORIES.includes(mealCategory)) {
          throw new ApiError(422, `meal_category tidak valid: ${item.meal_category}`);
        }

        const portionG = Number(item.portion_g);
        if (!Number.isFinite(portionG) || portionG < 5 || portionG > 1500) {
          throw new ApiError(422, `portion_g tidak valid untuk ${foodId}: ${item.portion_g}`);
        }

        const foodName = food.food_name || food.foodName;
        const banned = this.containsBannedTerm(foodName, bannedTerms);
        if (banned) {
          throw new ApiError(422, `Makanan ${foodName} melanggar alergi/pantangan: ${banned}`);
        }

        if (halalRequired) {
          const nonHalal = this.containsBannedTerm(foodName, NON_HALAL_KEYWORDS);
          if (nonHalal) {
            throw new ApiError(422, `Makanan ${foodName} tidak halal: ${nonHalal}`);
          }
        }

        const forbiddenDiet = dietForbiddenKeywords(dietaryPattern);
        if (forbiddenDiet.length > 0) {
          const meat = this.containsBannedTerm(foodName, forbiddenDiet);
          if (meat) {
            throw new ApiError(422, `Makanan ${foodName} tidak sesuai diet ${dietaryPattern}: ${meat}`);
          }
        }

        const ratio = portionG / 100;
        const caloriesPer100g = food.calories_per_100g ?? food.per100g?.calories ?? 0;
        const proteinPer100g = food.protein_g_per_100g ?? food.per100g?.proteinG ?? 0;
        const carbsPer100g = food.carbs_g_per_100g ?? food.per100g?.carbsG ?? 0;
        const fatsPer100g = food.fat_g_per_100g ?? food.per100g?.fatG ?? 0;
        const calories = Math.round(Number(caloriesPer100g) * ratio);
        const protein = Math.round(Number(proteinPer100g) * ratio);
        const carbs = Math.round(Number(carbsPer100g) * ratio);
        const fats = Math.round(Number(fatsPer100g) * ratio);

        items.push({
          foodId,
          foodName,
          mealCategory,
          portionG: Math.round(portionG * 10) / 10,
          portionDescription: `${Math.round(portionG)} g ${foodName}`,
          calories,
          protein,
          carbs,
          fats,
          notes: item.notes ? String(item.notes).slice(0, 255) : null,
        });
      }

      if (items.length === 0) {
        throw new ApiError(422, `meal_schedule ${day} tidak memiliki item`);
      }

      const serverCalories = Number(nutritionTargets?.calories || 0);
      const expectedCalories = serverCalories > 0
        ? serverCalories
        : (Number.isFinite(targetCalories) && targetCalories > 0 ? targetCalories : 0);
      const tolerance = expectedCalories * 0.1;

      // Skala porsi kalau AI menghasilkan total terlalu kecil/besar.
      const adjustedItems = expectedCalories > 0
        ? this.scaleMealItemsToCalories(items, expectedCalories)
        : items;
      const adjustedTotalCalories = adjustedItems.reduce(
        (sum, entry) => sum + entry.calories,
        0
      );

      if (
        expectedCalories > 0 &&
        Math.abs(adjustedTotalCalories - expectedCalories) > tolerance
      ) {
        throw new ApiError(
          422,
          `Total kalori ${day} (${adjustedTotalCalories}) di luar toleransi ±10% dari target ${expectedCalories}`
        );
      }

      meals.push({
        day,
        targetCalories: Math.round(expectedCalories),
        targetProtein: Number(nutritionTargets?.protein) || (Number.isFinite(targetProtein) ? Math.round(targetProtein) : 0),
        targetCarbs: Number(nutritionTargets?.carbs) || (Number.isFinite(targetCarbs) ? Math.round(targetCarbs) : 0),
        targetFats: Number(nutritionTargets?.fats) || (Number.isFinite(targetFats) ? Math.round(targetFats) : 0),
        totalCalories: adjustedTotalCalories,
        items: adjustedItems,
      });
    }

    return {
      coachSummary: String(plan.coach_summary || '').slice(0, 1000),
      dailyCalorieTarget: Number(nutritionTargets?.calories) || Math.round(Number(plan.daily_calorie_target) || 0),
      workouts,
      meals,
    };
  }
}

module.exports = new PlanValidator();
