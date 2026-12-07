const healthProfileRepository = require('../repositories/HealthProfileRepository');
const { ApiError } = require('../middleware/errorHandler');

class HealthProfileService {
  async getByUserId(userId) {
    const profile = await healthProfileRepository.findByUserId(userId);
    if (!profile) throw new ApiError(404, 'Health profile tidak ditemukan');
    return this.format(profile);
  }

  async create(userId, data) {
    const existing = await healthProfileRepository.findByUserId(userId);
    if (existing) {
      throw new ApiError(400, 'Health profile sudah ada, gunakan update');
    }

    this.validate(data);
    const profile = await healthProfileRepository.create({ userId, ...data });
    await this.recomputeStepTargets(userId);
    return this.format(profile);
  }

  async update(userId, data) {
    const existing = await healthProfileRepository.findByUserId(userId);
    if (!existing) {
      throw new ApiError(404, 'Health profile tidak ditemukan, buat baru dulu');
    }

    this.validate(data);
    const profile = await healthProfileRepository.update(userId, data);
    await this.recomputeStepTargets(userId);
    return this.format(profile);
  }

  async upsert(userId, data) {
    this.validate(data);
    const existing = await healthProfileRepository.findByUserId(userId);
    const profile = existing
      ? await healthProfileRepository.update(userId, data)
      : await healthProfileRepository.create({ userId, ...data });
    await this.recomputeStepTargets(userId);
    return this.format(profile);
  }

  /**
   * Target langkah hari ini & ke depan dihitung ulang saat profil/BMI berubah.
   * Tanggal lampau dan override trainer tetap tidak berubah.
   */
  async recomputeStepTargets(userId) {
    try {
      // Lazy require supaya tidak ada circular dependency saat modul dimuat.
      const dailyStepTargetService = require('./DailyStepTargetService');
      await dailyStepTargetService.recomputeFuture(userId);
    } catch (err) {
      console.warn('[STEP TARGET] Gagal recompute setelah update profil:', err.message);
    }
  }

  async delete(userId) {
    const existing = await healthProfileRepository.findByUserId(userId);
    if (!existing) throw new ApiError(404, 'Health profile tidak ditemukan');
    await healthProfileRepository.delete(userId);
  }

  validate(data) {
    if (data.currentWeight !== undefined && (data.currentWeight <= 0 || data.currentWeight > 500)) {
      throw new ApiError(400, 'currentWeight harus antara 0-500 kg');
    }
    if (data.height !== undefined && (data.height <= 0 || data.height > 300)) {
      throw new ApiError(400, 'height harus antara 0-300 cm');
    }
    if (
      data.goal &&
      ![
        'WEIGHT_LOSS',
        'MAINTENANCE',
        'MUSCLE_GAIN',
        'RECOMPOSITION',
        'ENDURANCE',
      ].includes(data.goal)
    ) {
      throw new ApiError(
        400,
        'goal harus WEIGHT_LOSS, MAINTENANCE, MUSCLE_GAIN, RECOMPOSITION, atau ENDURANCE'
      );
    }
    if (data.age !== undefined && data.age !== null && (data.age < 10 || data.age > 120)) {
      throw new ApiError(400, 'age harus antara 10-120 tahun');
    }
    if (data.gender !== undefined && data.gender !== null) {
      data.gender = this.normalizeGender(data.gender);
      if (!data.gender) {
        throw new ApiError(400, 'gender harus MALE, FEMALE, atau OTHER');
      }
    }
    if (data.activityLevel !== undefined && data.activityLevel !== null) {
      data.activityLevel = this.normalizeActivityLevel(data.activityLevel);
      if (!data.activityLevel) {
        throw new ApiError(400, 'activityLevel harus SEDENTARY, LIGHT, MODERATE, ACTIVE, atau VERY_ACTIVE');
      }
    }
    if (data.experienceLevel !== undefined && data.experienceLevel !== null) {
      data.experienceLevel = this.normalizeExperienceLevel(data.experienceLevel);
      if (!data.experienceLevel) {
        throw new ApiError(400, 'experienceLevel harus BEGINNER, INTERMEDIATE, atau ADVANCED');
      }
    }
    if (data.bmi !== undefined && data.bmi !== null) {
      const bmi = Number(data.bmi);
      if (!Number.isFinite(bmi) || bmi < 5 || bmi > 100) {
        throw new ApiError(400, 'bmi harus antara 5-100');
      }
      data.bmi = Math.round(bmi * 10) / 10;
    }
  }

  /// Mobile mengirim label ('Male'/'Female'/'Others'), DB memakai enum uppercase.
  normalizeGender(gender) {
    const value = String(gender).trim().toUpperCase();
    if (value === 'MALE') return 'MALE';
    if (value === 'FEMALE') return 'FEMALE';
    if (value === 'OTHER' || value === 'OTHERS') return 'OTHER';
    return null;
  }

  /// Mobile mengirim label hasil UI ('Sedentary'/'Lightly Active'/'Very Active'),
  /// DB memakai enum uppercase: SEDENTARY / LIGHT / MODERATE / ACTIVE / VERY_ACTIVE.
  normalizeActivityLevel(value) {
    const key = String(value).trim().toUpperCase().replace(/[\s-]+/g, '_');
    const allowed = {
      SEDENTARY: 'SEDENTARY',
      LIGHT: 'LIGHT',
      LIGHTLY_ACTIVE: 'LIGHT',
      MODERATE: 'MODERATE',
      ACTIVE: 'ACTIVE',
      VERY_ACTIVE: 'VERY_ACTIVE',
    };
    return allowed[key] || null;
  }

  /// Mobile mengirim label hasil UI ('Beginner'/'Intermediate'/'Advanced'),
  /// DB memakai enum uppercase.
  normalizeExperienceLevel(value) {
    const key = String(value).trim().toUpperCase().replace(/[\s-]+/g, '_');
    const allowed = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'];
    return allowed.includes(key) ? key : null;
  }

  safeJsonParse(value, fallback = []) {
    if (typeof value !== 'string') return value ?? fallback;
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }

  format(profile) {
    if (!profile) return null;
    return {
      ...profile,
      injuries: this.safeJsonParse(profile.injuries, []),
      allergies: this.safeJsonParse(profile.allergies, []),
    };
  }
}

module.exports = new HealthProfileService();
