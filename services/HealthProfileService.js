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
    return healthProfileRepository.create({ userId, ...data });
  }

  async update(userId, data) {
    const existing = await healthProfileRepository.findByUserId(userId);
    if (!existing) {
      throw new ApiError(404, 'Health profile tidak ditemukan, buat baru dulu');
    }

    this.validate(data);
    return healthProfileRepository.update(userId, data);
  }

  async upsert(userId, data) {
    this.validate(data);
    const existing = await healthProfileRepository.findByUserId(userId);
    if (existing) {
      return healthProfileRepository.update(userId, data);
    }
    return healthProfileRepository.create({ userId, ...data });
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
    if (data.goal && !['WEIGHT_LOSS', 'MAINTENANCE', 'MUSCLE_GAIN'].includes(data.goal)) {
      throw new ApiError(400, 'goal harus WEIGHT_LOSS, MAINTENANCE, atau MUSCLE_GAIN');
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
    if (data.activityLevel && !['SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE'].includes(data.activityLevel)) {
      throw new ApiError(400, 'activityLevel harus SEDENTARY, LIGHT, MODERATE, ACTIVE, atau VERY_ACTIVE');
    }
    if (data.experienceLevel && !['BEGINNER', 'INTERMEDIATE', 'ADVANCED'].includes(data.experienceLevel)) {
      throw new ApiError(400, 'experienceLevel harus BEGINNER, INTERMEDIATE, atau ADVANCED');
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

  format(profile) {
    return {
      ...profile,
      injuries: typeof profile.injuries === 'string' ? JSON.parse(profile.injuries) : profile.injuries,
      allergies: typeof profile.allergies === 'string' ? JSON.parse(profile.allergies) : profile.allergies,
    };
  }
}

module.exports = new HealthProfileService();
