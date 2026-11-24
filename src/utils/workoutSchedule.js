/**
 * Helper jadwal latihan mingguan.
 *
 * Sumber kebenaran jadwal adalah `client_preferences.workout_days`
 * (array hari). `workout_frequency` hanya label untuk tampilan dan fallback
 * data lama.
 */

const DAYS = [
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
];

// Split lama berbasis frekuensi. Dipakai hanya kalau workout_days belum ada.
const LEGACY_SPLITS_BY_FREQUENCY = {
  2: {
    MONDAY: 'STRENGTH_UPPER',
    THURSDAY: 'STRENGTH_LOWER',
  },
  3: {
    MONDAY: 'STRENGTH_UPPER',
    WEDNESDAY: 'STRENGTH_LOWER',
    FRIDAY: 'CARDIO',
  },
  4: {
    MONDAY: 'STRENGTH_UPPER',
    TUESDAY: 'STRENGTH_LOWER',
    THURSDAY: 'STRENGTH_UPPER',
    SATURDAY: 'CARDIO',
  },
  5: {
    MONDAY: 'STRENGTH_UPPER',
    TUESDAY: 'STRENGTH_LOWER',
    WEDNESDAY: 'CARDIO',
    FRIDAY: 'STRENGTH_UPPER',
    SATURDAY: 'STRENGTH_LOWER',
  },
  6: {
    MONDAY: 'STRENGTH_UPPER',
    TUESDAY: 'STRENGTH_LOWER',
    WEDNESDAY: 'CARDIO',
    THURSDAY: 'STRENGTH_UPPER',
    FRIDAY: 'STRENGTH_LOWER',
    SATURDAY: 'MOBILITY',
  },
  7: {
    MONDAY: 'STRENGTH_UPPER',
    TUESDAY: 'STRENGTH_LOWER',
    WEDNESDAY: 'CARDIO',
    THURSDAY: 'STRENGTH_UPPER',
    FRIDAY: 'STRENGTH_LOWER',
    SATURDAY: 'CARDIO',
    SUNDAY: 'MOBILITY',
  },
};

// Urutan tipe latihan untuk hari-hari yang dipilih user.
const SPLIT_TEMPLATE_BY_COUNT = {
  2: ['FULL_BODY', 'FULL_BODY'],
  3: ['STRENGTH_UPPER', 'STRENGTH_LOWER', 'CARDIO'],
  4: ['STRENGTH_UPPER', 'STRENGTH_LOWER', 'STRENGTH_UPPER', 'CARDIO'],
  5: ['STRENGTH_UPPER', 'STRENGTH_LOWER', 'CARDIO', 'STRENGTH_UPPER', 'STRENGTH_LOWER'],
  6: ['STRENGTH_UPPER', 'STRENGTH_LOWER', 'CARDIO', 'STRENGTH_UPPER', 'STRENGTH_LOWER', 'MOBILITY'],
  7: ['STRENGTH_UPPER', 'STRENGTH_LOWER', 'CARDIO', 'STRENGTH_UPPER', 'STRENGTH_LOWER', 'CARDIO', 'MOBILITY'],
};

function parseWorkoutDays(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return value.split(',');
    }
  }
  return [];
}

/**
 * Normalisasi input hari menjadi array unik, uppercase, urut Senin-Minggu.
 * Nilai yang tidak valid dibuang.
 */
function normalizeWorkoutDays(value) {
  const raw = parseWorkoutDays(value);
  const seen = new Set();

  for (const item of raw) {
    const day = String(item || '').trim().toUpperCase();
    if (DAYS.includes(day)) seen.add(day);
  }

  return DAYS.filter((day) => seen.has(day));
}

function parseFrequency(value) {
  const match = String(value ?? '').match(/\d+/);
  if (!match) return null;
  const parsed = Number.parseInt(match[0], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

function clampFrequency(value) {
  const parsed = typeof value === 'number' ? value : parseFrequency(value);
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(7, Math.max(1, parsed));
}

/**
 * Fallback untuk data lama yang belum punya workout_days.
 * Mengembalikan daftar hari dari split frekuensi.
 */
function fallbackWorkoutDays(workoutFrequency) {
  const frequency = clampFrequency(workoutFrequency);
  const split = LEGACY_SPLITS_BY_FREQUENCY[frequency] || LEGACY_SPLITS_BY_FREQUENCY[3];
  return DAYS.filter((day) => Object.prototype.hasOwnProperty.call(split, day));
}

function buildDayTypeMap(workoutDays) {
  const days = normalizeWorkoutDays(workoutDays);
  const template = SPLIT_TEMPLATE_BY_COUNT[days.length] || SPLIT_TEMPLATE_BY_COUNT[3];
  const map = {};
  for (const day of DAYS) map[day] = 'REST';
  days.forEach((day, index) => {
    map[day] = template[index] || 'FULL_BODY';
  });
  return map;
}

function validateWorkoutDays(value) {
  const raw = parseWorkoutDays(value);
  if (!Array.isArray(raw) || raw.length === 0) {
    return { valid: false, days: [], error: 'workoutDays wajib berisi 2-6 hari' };
  }

  const normalized = normalizeWorkoutDays(raw);
  if (normalized.length !== raw.length) {
    return { valid: false, days: normalized, error: 'workoutDays berisi hari duplikat atau tidak valid' };
  }
  if (normalized.length < 2 || normalized.length > 6) {
    return { valid: false, days: normalized, error: 'workoutDays harus berisi 2-6 hari' };
  }
  return { valid: true, days: normalized };
}

function isConsecutive(days) {
  const normalized = normalizeWorkoutDays(days);
  for (let i = 1; i < normalized.length; i++) {
    if (DAYS.indexOf(normalized[i]) - DAYS.indexOf(normalized[i - 1]) === 1) return true;
  }
  // Minggu dan Senin juga berurutan secara mingguan.
  return normalized.includes('SUNDAY') && normalized.includes('MONDAY');
}

module.exports = {
  DAYS,
  LEGACY_SPLITS_BY_FREQUENCY,
  SPLIT_TEMPLATE_BY_COUNT,
  normalizeWorkoutDays,
  fallbackWorkoutDays,
  buildDayTypeMap,
  validateWorkoutDays,
  parseFrequency,
  clampFrequency,
  isConsecutive,
};
