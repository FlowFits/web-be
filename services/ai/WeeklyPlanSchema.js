const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const MEAL_CATEGORIES = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

const WEEKLY_PLAN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['coach_summary', 'daily_calorie_target', 'workout_schedule', 'meal_schedule'],
  properties: {
    coach_summary: {
      type: 'string',
      description:
        'Ringkasan plan 2-3 kalimat bahasa Indonesia sederhana dan hangat. Sebutkan fokus utama minggu ini dan satu tips singkat. Maksimal 600 karakter.',
    },
    daily_calorie_target: {
      type: 'integer',
      minimum: 1000,
      maximum: 6000,
    },
    workout_schedule: {
      type: 'array',
      minItems: 7,
      maxItems: 7,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['day', 'title', 'items'],
        properties: {
          day: { type: 'string', enum: DAYS },
          title: { type: 'string' },
          items: {
            type: 'array',
            maxItems: 10,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['exercise_id', 'sets', 'reps', 'rest_seconds', 'notes'],
              properties: {
                exercise_id: { type: 'string' },
                sets: { type: 'integer', minimum: 1, maximum: 10 },
                reps: { type: 'integer', minimum: 1, maximum: 50 },
                rest_seconds: { type: 'integer', minimum: 0, maximum: 300 },
                notes: { type: 'string' },
              },
            },
          },
        },
      },
    },
    meal_schedule: {
      type: 'array',
      minItems: 7,
      maxItems: 7,
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'day',
          'target_calories',
          'target_protein_g',
          'target_carbs_g',
          'target_fats_g',
          'items',
        ],
        properties: {
          day: { type: 'string', enum: DAYS },
          target_calories: { type: 'integer', minimum: 1000, maximum: 6000 },
          target_protein_g: { type: 'integer', minimum: 30, maximum: 400 },
          target_carbs_g: { type: 'integer', minimum: 20, maximum: 800 },
          target_fats_g: { type: 'integer', minimum: 10, maximum: 250 },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: 12,
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['meal_category', 'food_id', 'portion_g', 'notes'],
              properties: {
                meal_category: { type: 'string', enum: MEAL_CATEGORIES },
                food_id: { type: 'string' },
                portion_g: { type: 'number', minimum: 5, maximum: 1500 },
                notes: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
};

module.exports = { WEEKLY_PLAN_SCHEMA, DAYS, MEAL_CATEGORIES };
