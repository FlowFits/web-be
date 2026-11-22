const weeklyReportRepository = require('../repositories/WeeklyReportRepository');
const { dateString, dateOnly } = require('../src/utils/time');

const WORKOUT_WEIGHT = 0.6;
const MEAL_WEIGHT = 0.4;
const SCORE_VERSION = 'v1';

class WeeklyReportService {
  computeCompliance(workoutPercentage, mealPercentage, workoutTotal, mealTotal) {
    const hasWorkout = Number(workoutTotal) > 0;
    const hasMeal = Number(mealTotal) > 0;

    if (!hasWorkout && !hasMeal) return null;
    if (!hasWorkout) return Number(mealPercentage);
    if (!hasMeal) return Number(workoutPercentage);

    return (
      Math.round(
        (WORKOUT_WEIGHT * Number(workoutPercentage) +
          MEAL_WEIGHT * Number(mealPercentage)) * 100
      ) / 100
    );
  }

  format(row) {
    if (!row) return null;
    let scoreWeights = row.score_weights;
    let reportJson = row.report_json;
    if (typeof scoreWeights === 'string') {
      try { scoreWeights = JSON.parse(scoreWeights); } catch { scoreWeights = null; }
    }
    if (typeof reportJson === 'string') {
      try { reportJson = JSON.parse(reportJson); } catch { reportJson = null; }
    }

    return {
      id: row.id,
      weeklyPlanId: row.weekly_plan_id,
      clientId: row.client_id,
      weekNumber: Number(row.week_number),
      periodStart: row.period_start,
      periodEnd: row.period_end,
      workoutTotal: Number(row.workout_total),
      workoutCompleted: Number(row.workout_completed),
      workoutPercentage: Number(row.workout_percentage),
      mealTotal: Number(row.meal_total),
      mealCompleted: Number(row.meal_completed),
      mealPercentage: Number(row.meal_percentage),
      weightStart: row.weight_start != null ? Number(row.weight_start) : null,
      weightEnd: row.weight_end != null ? Number(row.weight_end) : null,
      weightDelta: row.weight_delta != null ? Number(row.weight_delta) : null,
      stepTotal: Number(row.step_total),
      stepTargetTotal: Number(row.step_target_total),
      stepPercentage: Number(row.step_percentage),
      stepIsScored: Boolean(row.step_is_scored),
      complianceScore: row.compliance_score != null ? Number(row.compliance_score) : null,
      scoreWeights,
      scoreVersion: row.score_version,
      isFullyCompliant: Boolean(row.is_fully_compliant),
      isProvisional: Boolean(row.is_provisional),
      reportJson,
      generatedAt: row.generated_at,
      updatedAt: row.updated_at,
    };
  }

  async generateForPlan(weeklyPlan, { provisional = null, force = false } = {}) {
    if (!weeklyPlan) return null;

    const existing = await weeklyReportRepository.findByClientAndPeriod(
      weeklyPlan.client_id,
      weeklyPlan.week_number,
      weeklyPlan.start_date
    );

    if (existing && !existing.is_provisional && !force) {
      return this.format(existing);
    }

    const periodStart = dateOnly(weeklyPlan.start_date);
    const periodEnd = dateOnly(weeklyPlan.end_date);
    const today = dateString();
    const isProvisional = provisional == null ? periodEnd >= today : Boolean(provisional);

    const workout = await weeklyReportRepository.getWorkoutAggregate(
      weeklyPlan.id,
      periodStart,
      periodEnd
    );
    const meal = await weeklyReportRepository.getMealAggregate(
      weeklyPlan.id,
      periodStart,
      periodEnd
    );
    const steps = await weeklyReportRepository.getStepAggregate(
      weeklyPlan.client_id,
      periodStart,
      periodEnd
    );
    const weight = await weeklyReportRepository.getWeightRange(
      weeklyPlan.client_id,
      periodStart,
      periodEnd
    );
    const stepDaily = await weeklyReportRepository.getStepDaily(
      weeklyPlan.client_id,
      periodStart,
      periodEnd
    );

    const workoutPercentage = workout.total > 0
      ? Math.round((workout.completed / workout.total) * 10000) / 100
      : 0;
    const mealPercentage = meal.total > 0
      ? Math.round((meal.completed / meal.total) * 10000) / 100
      : 0;
    const stepPercentage = steps.totalTarget > 0
      ? Math.round((steps.totalSteps / steps.totalTarget) * 10000) / 100
      : 0;

    const complianceScore = this.computeCompliance(
      workoutPercentage,
      mealPercentage,
      workout.total,
      meal.total
    );

    const scoreWeights = {
      workoutWeight: WORKOUT_WEIGHT,
      mealWeight: MEAL_WEIGHT,
      scoreVersion: SCORE_VERSION,
    };

    const reportJson = {
      dailySteps: stepDaily.map((row) => ({
        date: row.log_date,
        steps: Number(row.step_count || 0),
        target: row.target_steps != null ? Number(row.target_steps) : null,
      })),
      scoreNote:
        'Langkah harian ditampilkan sebagai total aktual/target dan tidak masuk compliance score.',
    };

    const payload = {
      weeklyPlanId: weeklyPlan.id,
      clientId: weeklyPlan.client_id,
      weekNumber: weeklyPlan.week_number,
      periodStart,
      periodEnd,
      workoutTotal: workout.total,
      workoutCompleted: workout.completed,
      workoutPercentage,
      mealTotal: meal.total,
      mealCompleted: meal.completed,
      mealPercentage,
      weightStart: weight.start,
      weightEnd: weight.end,
      weightDelta: weight.delta,
      stepTotal: steps.totalSteps,
      stepTargetTotal: steps.totalTarget,
      stepPercentage,
      stepIsScored: false,
      complianceScore,
      scoreWeights,
      scoreVersion: SCORE_VERSION,
      isFullyCompliant: workoutPercentage >= 100 && mealPercentage >= 100 && workout.total > 0 && meal.total > 0,
      isProvisional,
      reportJson,
    };

    const saved = existing
      ? await weeklyReportRepository.update(existing.id, payload)
      : await weeklyReportRepository.create(payload);

    return this.format(saved);
  }

  async getByPlanId(weeklyPlanId) {
    const rows = await weeklyReportRepository.findByPlanId(weeklyPlanId);
    return rows.map((row) => this.format(row));
  }

  async getByClientId(clientId, limit = 12) {
    const rows = await weeklyReportRepository.findByClientId(clientId, limit);
    return rows.map((row) => this.format(row));
  }

  async getByClientAndPeriod(clientId, weekNumber, periodStart) {
    const row = await weeklyReportRepository.findByClientAndPeriod(
      clientId,
      weekNumber,
      periodStart
    );
    return this.format(row);
  }

  async finalizeForPlan(weeklyPlan) {
    return this.generateForPlan(weeklyPlan, { provisional: false, force: true });
  }
}

module.exports = new WeeklyReportService();
