const weeklyReportRepository = require('../repositories/WeeklyReportRepository');
const { ApiError } = require('../middleware/errorHandler');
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

  summarizeMealIntake(daily) {
    const days = (Array.isArray(daily) ? daily : [])
      .filter((row) => Number(row.targetCalories) > 0)
      .map((row) => {
        const consumedCalories = Math.round(Number(row.consumedCalories) || 0);
        const targetCalories = Math.round(Number(row.targetCalories) || 0);
        return {
          date: row.date,
          consumedCalories,
          targetCalories,
          excessCalories: consumedCalories - targetCalories,
        };
      })
      .filter((row) => row.excessCalories > 0);

    return {
      daysOverTarget: days.length,
      totalExcessCalories: days.reduce((sum, row) => sum + row.excessCalories, 0),
      days,
    };
  }

  formatPercent(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0%';
    const rounded = Math.round(number * 10) / 10;
    return Number.isInteger(rounded)
      ? `${rounded}%`
      : `${rounded.toFixed(1).replace('.', ',')}%`;
  }

  formatNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '0';
    return new Intl.NumberFormat('id-ID').format(Math.round(number));
  }

  buildSummaryText(report) {
    if (!report) return 'Belum ada data evaluasi minggu ini.';

    const parts = [];
    if (report.isProvisional) parts.push('Laporan sementara.');

    const hasWorkout = Number(report.workoutTotal) > 0;
    const hasMeal = Number(report.mealTotal) > 0;
    const workoutPct = Number(report.workoutPercentage) || 0;
    const mealPct = Number(report.mealPercentage) || 0;

    if (hasWorkout && hasMeal) {
      parts.push(
        `Minggu ini kamu menyelesaikan ${this.formatPercent(workoutPct)} latihan dan ${this.formatPercent(mealPct)} meal plan.`
      );

      if (report.isFullyCompliant) {
        parts.push('Semua target tercapai. Luar biasa, pertahankan!');
      } else if (workoutPct >= mealPct + 10) {
        parts.push('Latihanmu lebih konsisten; meal plan masih bisa ditingkatkan.');
      } else if (mealPct >= workoutPct + 10) {
        parts.push('Meal plan-mu lebih konsisten; latihan masih bisa ditingkatkan.');
      } else {
        parts.push('Latihan dan meal plan-mu sudah cukup seimbang.');
      }

      const lower = workoutPct <= mealPct ? 'latihan' : 'meal plan';
      const lowest = Math.min(workoutPct, mealPct);
      if (lowest < 50) {
        parts.push(`Fokus minggu depan: tingkatkan ${lower} sedikit demi sedikit.`);
      } else if (lowest < 80) {
        parts.push(`Fokus minggu depan: jaga konsistensi ${lower}.`);
      } else {
        parts.push('Pertahankan konsistensi dan jangan lupa recovery.');
      }
    } else if (hasWorkout) {
      parts.push(
        `Minggu ini kamu menyelesaikan ${this.formatPercent(workoutPct)} latihan.`
      );
      parts.push('Belum ada data meal plan yang cukup untuk dinilai.');
    } else if (hasMeal) {
      parts.push(
        `Minggu ini kamu menyelesaikan ${this.formatPercent(mealPct)} meal plan.`
      );
      parts.push('Belum ada data latihan yang cukup untuk dinilai.');
    } else {
      parts.push('Belum cukup data latihan dan meal plan untuk dinilai minggu ini.');
    }

    const intake = report.mealIntake;
    if (intake && Number(intake.daysOverTarget) > 0) {
      parts.push(
        `Asupan kalori melebihi target harian pada ${intake.daysOverTarget} hari, total kelebihan ${this.formatNumber(intake.totalExcessCalories)} kkal.`
      );
    }

    const substitutions = report.mealSubstitutions;
    if (substitutions && Number(substitutions.count) > 0) {
      parts.push(
        `${substitutions.count} makan diganti dengan custom meal.`
      );
    }

    if (Number(report.stepTargetTotal) > 0) {
      parts.push(
        `Langkah: ${this.formatNumber(report.stepTotal)} dari ${this.formatNumber(report.stepTargetTotal)} (${this.formatPercent(report.stepPercentage)}).`
      );
    }

    if (report.weightDelta != null && Number.isFinite(Number(report.weightDelta))) {
      const delta = Number(report.weightDelta);
      const formatted = Math.abs(delta).toFixed(1).replace('.', ',');
      if (delta < 0) {
        parts.push(`Berat badan turun ${formatted} kg.`);
      } else if (delta > 0) {
        parts.push(`Berat badan naik ${formatted} kg.`);
      } else {
        parts.push('Berat badan stabil.');
      }
    }

    return parts.join(' ').slice(0, 900);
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

    const formatted = {
      id: row.id,
      weeklyPlanId: row.weekly_plan_id,
      clientId: row.client_id,
      clientName: row.client_name || null,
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
      mealIntake: reportJson?.mealIntake || null,
      mealSubstitutions: reportJson?.mealSubstitutions || null,
      complianceScore: row.compliance_score != null ? Number(row.compliance_score) : null,
      scoreWeights,
      scoreVersion: row.score_version,
      isFullyCompliant: Boolean(row.is_fully_compliant),
      isProvisional: Boolean(row.is_provisional),
      reportJson,
      aiEvaluation: reportJson?.aiEvaluation || null,
      aiEvaluationGeneratedAt: reportJson?.aiEvaluationGeneratedAt || null,
      aiEvaluationStatus: reportJson?.aiEvaluationStatus || null,
      aiEvaluationMeta: reportJson?.aiEvaluationMeta || null,
      generatedAt: row.generated_at,
      updatedAt: row.updated_at,
    };

    return {
      ...formatted,
      summaryText: this.buildSummaryText(formatted),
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
      weeklyPlan.client_id,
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
    const intakeDaily = await weeklyReportRepository.getMealIntakeDaily(
      weeklyPlan.id,
      weeklyPlan.client_id,
      periodStart,
      periodEnd
    );
    const mealIntake = this.summarizeMealIntake(intakeDaily);
    const mealSubstitutions = await weeklyReportRepository.getSubstitutionSummary(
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

    let existingReportJson = {};
    if (existing?.report_json) {
      try {
        existingReportJson = typeof existing.report_json === 'string'
          ? JSON.parse(existing.report_json)
          : existing.report_json;
      } catch {
        existingReportJson = {};
      }
    }

    const reportJson = {
      ...existingReportJson,
      dailySteps: stepDaily.map((row) => ({
        date: row.log_date,
        steps: Number(row.step_count || 0),
        target: row.target_steps != null ? Number(row.target_steps) : null,
      })),
      mealIntake,
      mealSubstitutions,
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

  async getAll({ clientId = null, limit = 50 } = {}) {
    const rows = await weeklyReportRepository.findAll({
      clientId: clientId || null,
      limit,
    });
    return rows.map((row) => this.format(row));
  }

  async getById(id) {
    const reportId = String(id || '').trim();
    if (!reportId) throw new ApiError(400, 'id report wajib diisi');
    const row = await weeklyReportRepository.findById(reportId);
    if (!row) throw new ApiError(404, 'Weekly report tidak ditemukan');
    return this.format(row);
  }

  async updateById(id, payload = {}) {
    const reportId = String(id || '').trim();
    if (!reportId) throw new ApiError(400, 'id report wajib diisi');

    const row = await weeklyReportRepository.findById(reportId);
    if (!row) throw new ApiError(404, 'Weekly report tidak ditemukan');

    const { aiEvaluation, isProvisional, reportJson } = payload || {};
    const updates = {};

    let baseJson = {};
    if (row.report_json) {
      try {
        const parsed = typeof row.report_json === 'string'
          ? JSON.parse(row.report_json)
          : row.report_json;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          baseJson = { ...parsed };
        }
      } catch {
        baseJson = {};
      }
    }

    let nextJson = baseJson;
    let jsonChanged = false;

    if (reportJson !== undefined) {
      if (!reportJson || typeof reportJson !== 'object' || Array.isArray(reportJson)) {
        throw new ApiError(400, 'reportJson harus berupa object JSON');
      }
      nextJson = { ...reportJson };
      jsonChanged = true;
    }

    if (aiEvaluation !== undefined) {
      if (aiEvaluation !== null && typeof aiEvaluation !== 'string') {
        throw new ApiError(400, 'aiEvaluation harus berupa string');
      }
      nextJson = {
        ...nextJson,
        aiEvaluation: aiEvaluation === null ? '' : aiEvaluation.trim(),
      };
      jsonChanged = true;
    }

    if (jsonChanged) {
      updates.reportJson = nextJson;
    }

    if (isProvisional !== undefined) {
      if (typeof isProvisional !== 'boolean') {
        throw new ApiError(400, 'isProvisional wajib berupa boolean');
      }
      updates.isProvisional = isProvisional;
    }

    if (Object.keys(updates).length === 0) {
      throw new ApiError(
        400,
        'Minimal satu field (aiEvaluation, isProvisional, reportJson) harus diisi'
      );
    }

    const updated = await weeklyReportRepository.update(reportId, updates);
    return this.format(updated);
  }

  async delete(id) {
    const reportId = String(id || '').trim();
    if (!reportId) throw new ApiError(400, 'id report wajib diisi');
    const row = await weeklyReportRepository.findById(reportId);
    if (!row) throw new ApiError(404, 'Weekly report tidak ditemukan');
    await weeklyReportRepository.delete(reportId);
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
