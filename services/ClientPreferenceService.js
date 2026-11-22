const clientPreferenceRepository = require('../repositories/ClientPreferenceRepository');
const { ApiError } = require('../middleware/errorHandler');

class ClientPreferenceService {
  async getByUserId(userId) {
    const prefs = await clientPreferenceRepository.findByUserId(userId);
    if (!prefs) throw new ApiError(404, 'Preferensi klien tidak ditemukan');
    return clientPreferenceRepository.format(prefs);
  }

  async upsert(userId, data) {
    const normalized = this.validate(data);
    const saved = await clientPreferenceRepository.upsert(userId, normalized);
    return clientPreferenceRepository.format(saved);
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
