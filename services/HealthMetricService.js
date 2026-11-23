const healthProfileRepository = require('../repositories/HealthProfileRepository');

/**
 * Perhitungan metrik tubuh yang deterministik.
 *
 * Target langkah TIDAK dihitung oleh AI. AI hanya boleh menjelaskan target
 * yang sudah dihitung server lewat service ini.
 */
class HealthMetricService {
  computeBmi(weightKg, heightCm) {
    const weight = Number(weightKg);
    const height = Number(heightCm);
    if (!Number.isFinite(weight) || !Number.isFinite(height) || weight <= 0 || height <= 0) {
      return null;
    }
    const bmi = weight / Math.pow(height / 100, 2);
    return Math.round(bmi * 10) / 10;
  }

  bmiCategory(bmi) {
    if (bmi == null || bmi === '') return null;
    const value = Number(bmi);
    if (!Number.isFinite(value)) return null;
    if (value < 18.5) return 'UNDERWEIGHT';
    if (value < 25) return 'NORMAL';
    if (value < 30) return 'OVERWEIGHT';
    return 'OBESE';
  }

  activityMultiplier(activityLevel) {
    const map = {
      SEDENTARY: 1.2,
      LIGHT: 1.375,
      MODERATE: 1.55,
      ACTIVE: 1.725,
      VERY_ACTIVE: 1.9,
    };
    return map[activityLevel] || 1.375;
  }

  computeBmr({ weightKg, heightCm, age, gender }) {
    const weight = Number(weightKg);
    const height = Number(heightCm);
    if (!Number.isFinite(weight) || !Number.isFinite(height) || weight <= 0 || height <= 0) {
      return null;
    }

    const base = 10 * weight + 6.25 * height;
    const ageValue = Number(age);

    if (!Number.isFinite(ageValue)) {
      // Tanpa umur, BMR tidak bisa dihitung akurat.
      return null;
    }

    const genderValue = String(gender || '').toUpperCase();
    if (genderValue === 'MALE') return Math.round(base - 5 * ageValue + 5);
    if (genderValue === 'FEMALE') return Math.round(base - 5 * ageValue - 161);
    return Math.round(base - 5 * ageValue - 78); // OTHER / tidak diketahui
  }

  computeTdee(bmr, activityLevel) {
    if (!bmr) return null;
    return Math.round(bmr * this.activityMultiplier(activityLevel));
  }

  baseStepsForBmi(bmi) {
    if (bmi == null) return 8000;
    if (bmi < 18.5) return 7000;
    if (bmi < 25) return 8500;
    if (bmi < 30) return 9500;
    return 10000;
  }

  goalAdjustment(goal) {
    const map = {
      WEIGHT_LOSS: 1000,
      MUSCLE_GAIN: 500,
      RECOMPOSITION: 750,
      ENDURANCE: 1500,
      MAINTENANCE: 0,
    };
    return map[goal] || 0;
  }

  activityAdjustment(activityLevel) {
    const map = {
      SEDENTARY: -1000,
      LIGHT: 0,
      MODERATE: 500,
      ACTIVE: 1000,
      VERY_ACTIVE: 1500,
    };
    return map[activityLevel] || 0;
  }

  classifyDay(workoutTitle) {
    const title = String(workoutTitle || '').toLowerCase();
    if (!title) return 'REST';
    if (/rest|recovery|off day|libur/.test(title)) return 'REST';
    if (/mobility|stretch|yoga|pilates/.test(title)) return 'MOBILITY';
    if (/cardio|endurance|run|hiit|conditioning|circuit/.test(title)) return 'CARDIO';
    if (/leg|lower|squat|deadlift|glute|hamstring|quad/.test(title)) return 'STRENGTH_LOWER';
    return 'STRENGTH_UPPER';
  }

  dayFactor(dayType) {
    const map = {
      REST: 0.8,
      STRENGTH_LOWER: 0.9,
      STRENGTH_UPPER: 1.0,
      CARDIO: 1.2,
      MOBILITY: 0.9,
    };
    return map[dayType] ?? 1.0;
  }

  /**
   * Hitung target langkah untuk satu hari.
   * @param {object} params
   * @param {object|null} params.profile health_profiles row
   * @param {string|null} params.workoutTitle judul workout hari itu (null = rest)
   * @returns {{targetSteps:number, baseSteps:number, bmiValue:number|null,
   *   bmiCategory:string|null, context:object, reason:string,
   *   policyVersion:string}}
   */
  computeDailyStepTarget({ profile, workoutTitle = null }) {
    const policyVersion = 'v1';
    const weight = profile ? Number(profile.current_weight) : null;
    const height = profile ? Number(profile.height) : null;

    const bmiValue = this.computeBmi(weight, height);
    const bmiCategory = this.bmiCategory(bmiValue);
    const baseSteps = this.baseStepsForBmi(bmiValue);

    const goal = profile?.goal || 'MAINTENANCE';
    const activityLevel = profile?.activity_level || 'LIGHT';
    const dayType = this.classifyDay(workoutTitle);
    const factor = this.dayFactor(dayType);

    const goalAdjust = this.goalAdjustment(goal);
    const activityAdjust = this.activityAdjustment(activityLevel);

    const raw = Math.round((baseSteps + goalAdjust + activityAdjust) * factor);
    const clamped = Math.min(15000, Math.max(4000, raw));
    const targetSteps = Math.round(clamped / 500) * 500;

    const reasonParts = [];
    reasonParts.push(bmiValue != null ? `BMI ${bmiValue} (${bmiCategory})` : 'BMI tidak tersedia');
    reasonParts.push(`goal ${goal}`);
    reasonParts.push(`aktivitas ${activityLevel}`);
    reasonParts.push(`hari ${dayType} x${factor}`);
    if (bmiValue == null) reasonParts.push('default 8000');

    return {
      targetSteps,
      baseSteps,
      bmiValue,
      bmiCategory,
      policyVersion,
      context: {
        goal,
        activityLevel,
        dayType,
        workoutTitle: workoutTitle || null,
        adjustments: {
          base: baseSteps,
          goal: goalAdjust,
          activity: activityAdjust,
          dayFactor: factor,
        },
        rawTarget: raw,
        clampedTarget: clamped,
        policyVersion,
      },
      reason: reasonParts.join(', ').slice(0, 255),
    };
  }

  goalCalorieDelta(goal) {
    const map = {
      WEIGHT_LOSS: -500,
      MUSCLE_GAIN: 300,
      RECOMPOSITION: -200,
      ENDURANCE: 200,
      MAINTENANCE: 0,
    };
    return map[goal] ?? 0;
  }

  proteinPerKg(goal) {
    const map = {
      WEIGHT_LOSS: 2.0,
      MUSCLE_GAIN: 1.8,
      RECOMPOSITION: 2.0,
      ENDURANCE: 1.6,
      MAINTENANCE: 1.4,
    };
    return map[goal] ?? 1.6;
  }

  bmiTier(bmi) {
    if (bmi == null || bmi === '') return null;
    const value = Number(bmi);
    if (!Number.isFinite(value)) return null;
    if (value < 17) return 'UNDERWEIGHT_SEVERE';
    if (value < 18.5) return 'UNDERWEIGHT';
    if (value < 25) return 'NORMAL';
    if (value < 30) return 'OVERWEIGHT';
    if (value < 35) return 'OBESE_I';
    return 'OBESE_II';
  }

  /**
   * Policy kalori berbasis BMI.
   *
   * BMI abnormal menjadi safety/policy layer yang menimpa delta goal:
   *   - underweight: surplus, dan deficit goal di-override
   *   - overweight/obese: deficit berbasis persentase TDEE
   * BMI normal tetap memakai delta goal lama.
   */
  resolveCaloriePolicy({ goal, bmi, tdee }) {
    const policyVersion = 'v2-bmi';
    const goalDelta = this.goalCalorieDelta(goal);
    const category = this.bmiCategory(bmi);
    const tier = this.bmiTier(bmi);
    const base = Number(tdee);
    const hasBase = Number.isFinite(base) && base > 0;

    if (category == null || !hasBase) {
      return {
        policyVersion,
        bmiCategory: category,
        bmiTier: tier,
        goalDelta,
        bmiPolicyDelta: 0,
        finalDelta: goalDelta,
        safetyOverride: false,
        policyApplied: false,
        reason: category == null
          ? 'BMI tidak tersedia; memakai delta goal'
          : 'TDEE tidak tersedia; memakai delta goal',
      };
    }

    const value = Number(bmi);

    if (value < 18.5) {
      const pct = value < 17 ? 0.25 : 0.20;
      const surplus = Math.min(500, Math.round(base * pct));
      const safetyOverride = ['WEIGHT_LOSS', 'RECOMPOSITION'].includes(goal);

      return {
        policyVersion,
        bmiCategory: category,
        bmiTier: tier,
        goalDelta,
        bmiPolicyDelta: surplus,
        finalDelta: surplus,
        safetyOverride,
        policyApplied: true,
        reason: `BMI ${value} (${tier}), surplus ${Math.round(pct * 100)}% TDEE${safetyOverride ? ' (safety override goal)' : ''}`,
      };
    }

    if (value < 25) {
      return {
        policyVersion,
        bmiCategory: category,
        bmiTier: tier,
        goalDelta,
        bmiPolicyDelta: 0,
        finalDelta: goalDelta,
        safetyOverride: false,
        policyApplied: false,
        reason: `BMI ${value} (${tier}), memakai delta goal ${goalDelta}`,
      };
    }

    let pct = 0;
    if (value < 30) {
      // Overweight: deficit ringan, muscle gain/endurance maintenance.
      if (goal === 'WEIGHT_LOSS') pct = 0.15;
      else if (goal === 'RECOMPOSITION') pct = 0.10;
      else if (goal === 'MAINTENANCE') pct = 0.05;
      else pct = 0;
    } else if (value < 35) {
      // Obese I: deficit lebih tegas, muscle gain tetap deficit kecil.
      if (goal === 'WEIGHT_LOSS') pct = 0.20;
      else if (goal === 'RECOMPOSITION') pct = 0.15;
      else if (goal === 'MAINTENANCE') pct = 0.15;
      else pct = 0.10;
    } else {
      // Obese II / severe: deficit paling tegas.
      if (goal === 'WEIGHT_LOSS') pct = 0.25;
      else if (goal === 'RECOMPOSITION') pct = 0.20;
      else if (goal === 'MAINTENANCE') pct = 0.20;
      else pct = 0.15;
    }

    const deficit = pct > 0 ? Math.min(900, Math.round(base * pct)) : 0;
    const finalDelta = -deficit;

    return {
      policyVersion,
      bmiCategory: category,
      bmiTier: tier,
      goalDelta,
      bmiPolicyDelta: finalDelta,
      finalDelta,
      safetyOverride: false,
      policyApplied: true,
      reason: deficit > 0
        ? `BMI ${value} (${tier}), goal ${goal} -> defisit ${Math.round(pct * 100)}% TDEE`
        : `BMI ${value} (${tier}), goal ${goal} -> maintenance`,
    };
  }

  /**
   * Target nutrisi harian deterministik. Angka ini yang dikirim ke AI sebagai
   * acuan; AI tidak boleh mengarang target sendiri.
   */
  computeNutritionTargets(profile) {
    const weight = profile ? Number(profile.current_weight) : null;
    const height = profile ? Number(profile.height) : null;
    const age = profile ? Number(profile.age) : null;
    const gender = profile?.gender || null;
    const goal = profile?.goal || 'MAINTENANCE';
    const activityLevel = profile?.activity_level || 'LIGHT';

    const bmi = this.computeBmi(weight, height);
    const bmr = this.computeBmr({ weightKg: weight, heightCm: height, age, gender });
    const tdee = this.computeTdee(bmr, activityLevel);

    // Fallback bila data tubuh belum lengkap: pakai estimasi aman berbasis berat.
    const baseCalories = tdee
      || (Number.isFinite(weight) && weight > 0 ? Math.round(weight * 30) : 2000);
    const tdeeForPolicy = tdee || baseCalories;

    const policy = this.resolveCaloriePolicy({
      goal,
      bmi,
      tdee: tdeeForPolicy,
    });

    const floor = String(gender || '').toUpperCase() === 'FEMALE' ? 1200 : 1400;
    const calories = Math.max(
      floor,
      Math.round((baseCalories + policy.finalDelta) / 10) * 10
    );

    const protein = Math.round((Number.isFinite(weight) && weight > 0 ? weight : 60) * this.proteinPerKg(goal));
    const fats = Math.max(30, Math.round((calories * 0.25) / 9));
    const carbs = Math.max(50, Math.round((calories - protein * 4 - fats * 9) / 4));

    return {
      calories,
      protein,
      carbs,
      fats,
      bmr,
      tdee,
      goal,
      activityLevel,
      bmi,
      bmiCategory: policy.bmiCategory,
      bmiTier: policy.bmiTier,
      goalDelta: policy.goalDelta,
      bmiPolicyDelta: policy.bmiPolicyDelta,
      finalDelta: policy.finalDelta,
      safetyOverride: policy.safetyOverride,
      policyApplied: policy.policyApplied,
      reason: policy.reason,
      policyVersion: policy.policyVersion,
      tdeeSource: tdee
        ? 'BMR_ACTIVITY'
        : (Number.isFinite(weight) && weight > 0 ? 'WEIGHT_FALLBACK' : 'DEFAULT'),
    };
  }

  async getProfile(clientId) {
    return healthProfileRepository.findByUserId(clientId);
  }
}

module.exports = new HealthMetricService();
