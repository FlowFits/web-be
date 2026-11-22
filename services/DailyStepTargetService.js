const dailyStepTargetRepository = require('../repositories/DailyStepTargetRepository');
const healthMetricService = require('./HealthMetricService');
const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const { ApiError } = require('../middleware/errorHandler');
const { addDays, dateString, dayOfWeek } = require('../src/utils/time');

class DailyStepTargetService {
  format(row) {
    if (!row) return null;
    let context = row.context;
    if (typeof context === 'string') {
      try { context = JSON.parse(context); } catch { context = null; }
    }
    return {
      id: row.id,
      clientId: row.client_id,
      weeklyPlanId: row.weekly_plan_id,
      targetDate: row.target_date,
      targetSteps: Number(row.target_steps),
      baseSteps: Number(row.base_steps),
      bmiValue: row.bmi_value != null ? Number(row.bmi_value) : null,
      bmiCategory: row.bmi_category,
      context,
      source: row.source,
      policyVersion: row.policy_version,
      reason: row.reason,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getByClientAndDate(clientId, targetDate) {
    const row = await dailyStepTargetRepository.findByClientAndDate(clientId, targetDate);
    return this.format(row);
  }

  async list(clientId, startDate, endDate) {
    const rows = await dailyStepTargetRepository.findByClientAndRange(clientId, startDate, endDate);
    return rows.map((row) => this.format(row));
  }

  async getOrCreate(clientId, targetDate, { weeklyPlan = null } = {}) {
    const existing = await dailyStepTargetRepository.findByClientAndDate(clientId, targetDate);
    if (existing) return this.format(existing);

    let plan = weeklyPlan;
    if (!plan) {
      plan = await weeklyPlanRepository.findByClientAndDate(clientId, targetDate, { publishedOnly: false });
    }

    let workoutTitle = null;
    if (plan) {
      const workoutPlan = await workoutPlanRepository.findByWeeklyPlanIdAndDay(
        plan.id,
        dayOfWeek(targetDate)
      );
      workoutTitle = workoutPlan ? workoutPlan.title : null;
    }

    const profile = await healthMetricService.getProfile(clientId);
    const computed = healthMetricService.computeDailyStepTarget({ profile, workoutTitle });

    const created = await dailyStepTargetRepository.create({
      clientId,
      weeklyPlanId: plan ? plan.id : null,
      targetDate,
      targetSteps: computed.targetSteps,
      baseSteps: computed.baseSteps,
      bmiValue: computed.bmiValue,
      bmiCategory: computed.bmiCategory,
      context: computed.context,
      source: 'RULE',
      policyVersion: computed.policyVersion,
      reason: computed.reason,
    });

    return this.format(created);
  }

  async ensureWeekTargets(clientId, weeklyPlan) {
    if (!weeklyPlan) return [];
    const results = [];
    const today = dateString();

    for (let i = 0; i < 7; i++) {
      const targetDate = addDays(weeklyPlan.start_date, i);
      const existing = await dailyStepTargetRepository.findByClientAndDate(clientId, targetDate);

      if (existing) {
        // Tanggal lampau dan override trainer tidak boleh ditimpa.
        if (targetDate < today || existing.source === 'TRAINER_OVERRIDE') {
          results.push(this.format(existing));
          continue;
        }
      }

      let workoutTitle = null;
      const workoutPlan = await workoutPlanRepository.findByWeeklyPlanIdAndDay(
        weeklyPlan.id,
        dayOfWeek(targetDate)
      );
      workoutTitle = workoutPlan ? workoutPlan.title : null;

      const profile = await healthMetricService.getProfile(clientId);
      const computed = healthMetricService.computeDailyStepTarget({ profile, workoutTitle });

      const saved = await dailyStepTargetRepository.upsertRuleTarget({
        clientId,
        weeklyPlanId: weeklyPlan.id,
        targetDate,
        targetSteps: computed.targetSteps,
        baseSteps: computed.baseSteps,
        bmiValue: computed.bmiValue,
        bmiCategory: computed.bmiCategory,
        context: computed.context,
        source: 'RULE',
        policyVersion: computed.policyVersion,
        reason: computed.reason,
      });
      results.push(this.format(saved));
    }

    return results;
  }

  async override(clientId, targetDate, targetSteps, trainerId, reason = null) {
    const value = Number(targetSteps);
    if (!Number.isFinite(value) || value < 1000 || value > 30000) {
      throw new ApiError(400, 'targetSteps harus antara 1000-30000');
    }

    // Tanggal lampau bersifat immutable supaya laporan historis tidak berubah.
    if (String(targetDate).slice(0, 10) < dateString()) {
      throw new ApiError(400, 'Target langkah tanggal lampau tidak bisa diubah');
    }

    const existing = await dailyStepTargetRepository.findByClientAndDate(clientId, targetDate);
    if (existing) {
      const updated = await dailyStepTargetRepository.update(existing.id, {
        targetSteps: Math.round(value),
        source: 'TRAINER_OVERRIDE',
        reason: reason || `Override trainer ${trainerId}`,
      });
      return this.format(updated);
    }

    const profile = await healthMetricService.getProfile(clientId);
    const bmiValue = healthMetricService.computeBmi(
      profile?.current_weight,
      profile?.height
    );
    const created = await dailyStepTargetRepository.create({
      clientId,
      targetDate,
      targetSteps: Math.round(value),
      baseSteps: healthMetricService.baseStepsForBmi(bmiValue),
      bmiValue,
      bmiCategory: healthMetricService.bmiCategory(bmiValue),
      context: { overridden: true, trainerId },
      source: 'TRAINER_OVERRIDE',
      policyVersion: 'v1',
      reason: reason || `Override trainer ${trainerId}`,
    });
    return this.format(created);
  }

  /**
   * Hitung ulang target hari ini + tanggal future setelah profil/BMI berubah.
   * Tanggal lampau tidak diubah.
   */
  async recomputeFuture(clientId, fromDate = dateString()) {
    const plan = await weeklyPlanRepository.findActiveByClientId(clientId, { publishedOnly: false });
    const profile = await healthMetricService.getProfile(clientId);
    const today = dateString();
    const start = fromDate < today ? today : fromDate;
    const results = [];

    if (!plan) return results;

    for (let i = 0; i < 7; i++) {
      const targetDate = addDays(plan.start_date, i);
      if (targetDate < start) continue;

      const existing = await dailyStepTargetRepository.findByClientAndDate(clientId, targetDate);
      if (existing && existing.source === 'TRAINER_OVERRIDE') {
        results.push(this.format(existing));
        continue;
      }

      const workoutPlan = await workoutPlanRepository.findByWeeklyPlanIdAndDay(
        plan.id,
        dayOfWeek(targetDate)
      );
      const computed = healthMetricService.computeDailyStepTarget({
        profile,
        workoutTitle: workoutPlan ? workoutPlan.title : null,
      });

      const saved = await dailyStepTargetRepository.upsertRuleTarget({
        clientId,
        weeklyPlanId: plan.id,
        targetDate,
        targetSteps: computed.targetSteps,
        baseSteps: computed.baseSteps,
        bmiValue: computed.bmiValue,
        bmiCategory: computed.bmiCategory,
        context: computed.context,
        source: 'RULE',
        policyVersion: computed.policyVersion,
        reason: computed.reason,
      });
      results.push(this.format(saved));
    }

    return results;
  }
}

module.exports = new DailyStepTargetService();
