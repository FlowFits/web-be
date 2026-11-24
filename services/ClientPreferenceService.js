const clientPreferenceRepository = require('../repositories/ClientPreferenceRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const { ApiError } = require('../middleware/errorHandler');
const {
  normalizeWorkoutDays,
  validateWorkoutDays,
  parseFrequency,
} = require('../src/utils/workoutSchedule');
const {
  dateString,
  dateTimeString,
  addDays,
  startOfWeekMonday,
} = require('../src/utils/time');

const SCHEDULE_COOLDOWN_DAYS = 7;

class ClientPreferenceService {
  async getByUserId(userId) {
    const prefs = await clientPreferenceRepository.findByUserId(userId);
    if (!prefs) throw new ApiError(404, 'Preferensi klien tidak ditemukan');
    return this.formatPreference(prefs);
  }

  async upsert(userId, data, { role = 'CLIENT' } = {}) {
    const normalized = this.validate(data);

    const existing = await clientPreferenceRepository.findByUserId(userId);
    const incomingDays = normalized.workoutDays;

    // Jangan biarkan label frekuensi berubah tanpa mengirim daftar hari,
    // karena itu membuat jadwal dan label tidak konsisten.
    if (
      data.workoutDays === undefined &&
      data.workoutFrequency !== undefined &&
      existing
    ) {
      const existingDays = normalizeWorkoutDays(existing.workout_days);
      if (existingDays.length > 0) {
        const frequency = parseFrequency(data.workoutFrequency);
        if (frequency != null && frequency !== existingDays.length) {
          throw new ApiError(
            400,
            `workoutFrequency harus ${existingDays.length} Hari / Minggu`
          );
        }
      }
    }

    if (incomingDays !== undefined && existing) {
      const existingDays = normalizeWorkoutDays(existing.workout_days);
      const daysChanged = JSON.stringify(existingDays) !== JSON.stringify(incomingDays);

      if (daysChanged) {
        if (role === 'TRAINER') {
          throw new ApiError(403, 'Jadwal latihan hanya bisa diubah oleh klien');
        }

        const nextAllowedAt = this.nextEditAt(existing.schedule_updated_at);
        if (nextAllowedAt && nextAllowedAt.getTime() > Date.now()) {
          throw new ApiError(
            429,
            `Jadwal latihan hanya bisa diubah 1x per 7 hari. Coba lagi setelah ${dateTimeString(nextAllowedAt)}`
          );
        }

        normalized.scheduleUpdatedAt = new Date();
      }
    }

    const saved = await clientPreferenceRepository.upsert(userId, normalized);
    return this.formatPreference(saved);
  }

  async formatPreference(row) {
    if (!row) return null;
    const formatted = clientPreferenceRepository.format(row);
    const days = normalizeWorkoutDays(formatted.workout_days);
    const nextEditAt = this.nextEditAt(formatted.schedule_updated_at);

    return {
      ...formatted,
      workoutDays: days.length > 0 ? days : null,
      scheduleUpdatedAt: formatted.schedule_updated_at || null,
      scheduleNextEditAt: nextEditAt ? dateTimeString(nextEditAt) : null,
      scheduleEditAllowed: !nextEditAt || nextEditAt.getTime() <= Date.now(),
      appliesToWeekStart: await this.computeAppliesToWeekStart(formatted.user_id),
    };
  }

  nextEditAt(value) {
    if (!value) return null;
    const parsed = value instanceof Date
      ? new Date(value.getTime())
      : new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(parsed.getTime())) return null;
    parsed.setDate(parsed.getDate() + SCHEDULE_COOLDOWN_DAYS);
    return parsed;
  }

  /**
   * Perubahan jadwal dipakai untuk plan minggu depan yang belum digenerate.
   * Kalau plan Senin depan sudah ada, pakai minggu setelahnya.
   */
  async computeAppliesToWeekStart(userId) {
    const today = dateString();
    const nextMonday = addDays(startOfWeekMonday(today), 7);
    const existing = await weeklyPlanRepository.findByClientAndWeekStart(userId, nextMonday);
    return existing ? addDays(nextMonday, 7) : nextMonday;
  }

  // Buang field yang tidak dikenal dan normalisasi nilai label -> enum.
  // Mengembalikan objek baru; `data` asli tidak dimodifikasi.
  validate(data) {
    const out = {};

    if (data.dietaryPattern !== undefined && data.dietaryPattern !== null) {
      const value = this.normalizeDietaryPattern(data.dietaryPattern);
      if (!value) {
        throw new ApiError(400, 'dietaryPattern harus Omnivore, Vegetarian, Vegan, Pescatarian, Keto, atau Other');
      }
      out.dietaryPattern = value;
    }

    if (data.halalRequired !== undefined && data.halalRequired !== null) {
      out.halalRequired = this.toBoolean(data.halalRequired);
      if (out.halalRequired === null) {
        throw new ApiError(400, 'harus boolean true atau false');
      }
    }

    if (data.budgetLevel !== undefined && data.budgetLevel !== null) {
      const value = this.normalizeBudgetLevel(data.budgetLevel);
      if (!value) {
        throw new ApiError(400, 'budgetLevel harus LOW, MEDIUM, atau HIGH');
      }
      out.budgetLevel = value;
    }

    if (data.equipmentAccess !== undefined && data.equipmentAccess !== null) {
      const value = this.normalizeEquipmentAccess(data.equipmentAccess);
      if (!value) {
        throw new ApiError(400, 'equipmentAccess harus NONE, HOME_BASIC, HOME_DUMBBELLS, atau FULL_GYM');
      }
      out.equipmentAccess = value;
    }

    if (data.preferredWorkoutTime !== undefined && data.preferredWorkoutTime !== null) {
      const value = String(data.preferredWorkoutTime).trim().toUpperCase();
      if (!['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT'].includes(value)) {
        throw new ApiError(400, 'preferredWorkoutTime harus MORNING, AFTERNOON, EVENING, atau NIGHT');
      }
      out.preferredWorkoutTime = value;
    }

    if (data.maxCookingMinutes !== undefined && data.maxCookingMinutes !== null) {
      const minutes = Number(data.maxCookingMinutes);
      if (!Number.isFinite(minutes) || minutes < 0 || minutes > 240) {
        throw new ApiError(400, 'maxCookingMinutes harus antara 0-240');
      }
      out.maxCookingMinutes = minutes;
    }

    // Teks bebas dari UI (tidak punya ENUM di DB).
    for (const key of ['mealFrequency', 'workoutFrequency', 'sessionDuration']) {
      if (data[key] !== undefined && data[key] !== null) {
        const value = String(data[key]).trim();
        if (value.length === 0) {
          throw new ApiError(400, `${key} tidak boleh kosong`);
        }
        if (value.length > 64) {
          throw new ApiError(400, `${key} maksimal 64 karakter`);
        }
        out[key] = value;
      }
    }

    // Array string (multi-select di UI).
    for (const key of ['workoutStyles', 'supplements', 'foodDislikes', 'foodIntolerances']) {
      if (data[key] !== undefined && data[key] !== null) {
        if (!Array.isArray(data[key])) {
          throw new ApiError(400, `${key} harus berupa array`);
        }
        out[key] = data[key].map((item) => String(item).trim()).filter(Boolean);
      }
    }

    // Jadwal hari latihan eksplisit. Kalau ada, jumlahnya harus 2-6 dan
    // konsisten dengan label workoutFrequency.
    if (data.workoutDays !== undefined && data.workoutDays !== null) {
      const check = validateWorkoutDays(data.workoutDays);
      if (!check.valid) {
        throw new ApiError(400, check.error);
      }

      const frequency = parseFrequency(data.workoutFrequency);
      if (
        data.workoutFrequency !== undefined &&
        data.workoutFrequency !== null &&
        frequency !== check.days.length
      ) {
        throw new ApiError(400, `workoutFrequency harus ${check.days.length} Hari / Minggu`);
      }

      out.workoutDays = check.days;
      out.workoutFrequency = `${check.days.length} Hari / Minggu`;
    }

    if (data.weeklyAvailability !== undefined && data.weeklyAvailability !== null) {
      if (typeof data.weeklyAvailability !== 'object' || Array.isArray(data.weeklyAvailability)) {
        throw new ApiError(400, 'weeklyAvailability harus berupa objek');
      }
      out.weeklyAvailability = data.weeklyAvailability;
    }

    if (data.sleepTime !== undefined && data.sleepTime !== null) out.sleepTime = data.sleepTime;
    if (data.wakeTime !== undefined && data.wakeTime !== null) out.wakeTime = data.wakeTime;

    return out;
  }

  /// Label UI Step 3 -> enum DB. 'Halal-only' lama tetap diterima
  /// supaya klien yang belum diperbarui tidak rusak.
  normalizeDietaryPattern(value) {
    const key = String(value).trim().toLowerCase();
    const allowed = {
      omnivore: 'OMNIVORE',
      'bebas / omnivore': 'OMNIVORE',
      vegetarian: 'VEGETARIAN',
      vegan: 'VEGAN',
      pescatarian: 'PESCATARIAN',
      'halal-only': 'OTHER',
      other: 'OTHER',
      keto: 'KETO',
    };
    return allowed[key] || null;
  }

  /// Label UI Step 3 -> enum DB.
  normalizeBudgetLevel(value) {
    const key = String(value).trim().toLowerCase();
    const allowed = {
      low: 'LOW',
      medium: 'MEDIUM',
      high: 'HIGH',
      'ekonomis / masak rumahan': 'LOW',
      'standar kantin / katering': 'MEDIUM',
      'sering makan di luar': 'HIGH',
    };
    return allowed[key] || null;
  }

  /// Label UI Step 2 -> enum DB.
  normalizeEquipmentAccess(value) {
    const key = String(value).trim().toLowerCase();
    const allowed = {
      none: 'NONE',
      home_basic: 'HOME_BASIC',
      home_dumbbells: 'HOME_DUMBBELLS',
      full_gym: 'FULL_GYM',
      'commercial gym': 'FULL_GYM',
      'home workout': 'HOME_BASIC',
      'minimal equipment': 'HOME_DUMBBELLS',
    };
    return allowed[key] || null;
  }

  toBoolean(value) {
    if (typeof value === 'boolean') return value;
    if (value === 1 || value === '1' || value === 'true') return true;
    if (value === 0 || value === '0' || value === 'false') return false;
    return null;
  }
}

module.exports = new ClientPreferenceService();
