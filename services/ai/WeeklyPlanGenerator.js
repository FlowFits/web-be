const catalogRepository = require('./CatalogRepository');
const promptBuilder = require('./PromptBuilder');
const openAiClient = require('./OpenAiClient');
const planValidator = require('./PlanValidator');
const { WEEKLY_PLAN_SCHEMA } = require('./WeeklyPlanSchema');
const healthMetricService = require('../HealthMetricService');
const weeklyPlanService = require('../WeeklyPlanService');
const weeklyPlanRepository = require('../../repositories/WeeklyPlanRepository');
const aiGenerationJobRepository = require('../../repositories/AiGenerationJobRepository');
const dailyStepTargetService = require('../DailyStepTargetService');
const { ApiError } = require('../../middleware/errorHandler');
const {
  addDays,
  dateString,
  startOfWeekMonday,
  isPast,
} = require('../../src/utils/time');

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

const SYNTHETIC_TITLES = {
  STRENGTH_UPPER: 'Upper Body Strength',
  STRENGTH_LOWER: 'Lower Body Strength',
  CARDIO: 'Cardio Conditioning',
  MOBILITY: 'Mobility',
  REST: null,
};

const SPLITS_BY_FREQUENCY = {
  1: { MONDAY: 'STRENGTH_UPPER' },
  2: { MONDAY: 'STRENGTH_UPPER', THURSDAY: 'STRENGTH_LOWER' },
  3: { MONDAY: 'STRENGTH_UPPER', WEDNESDAY: 'STRENGTH_LOWER', FRIDAY: 'CARDIO' },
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

class WeeklyPlanGenerator {
  async resolveWeekStart(
    clientId,
    requestedWeekStart = null,
    startToday = false
  ) {
    // Onboarding week 1: mulai dari hari ini, bukan Senin berikutnya.
    if (startToday) {
      return requestedWeekStart || dateString();
    }

    if (requestedWeekStart) {
      return startOfWeekMonday(requestedWeekStart);
    }

    const today = dateString();
    const currentMonday = startOfWeekMonday(today);
    const existingThisWeek = await weeklyPlanRepository.findByClientAndWeekStart(
      clientId,
      currentMonday
    );

    // Senin pagi sebelum 06:00 masih boleh memakai minggu berjalan.
    if (today === currentMonday && !existingThisWeek) {
      return currentMonday;
    }

    return addDays(currentMonday, 7);
  }

  buildStepTargetPlan(profile, weekStart, workoutFrequency) {
    const parsedFrequency = Number.parseInt(String(workoutFrequency ?? ''), 10);
    const frequency = Number.isFinite(parsedFrequency)
      ? Math.min(7, Math.max(1, parsedFrequency))
      : 3;
    const split = SPLITS_BY_FREQUENCY[frequency] || SPLITS_BY_FREQUENCY[3];

    return DAYS.map((day, index) => {
      const targetDate = addDays(weekStart, index);
      const dayType = split[day] || 'REST';
      const computed = healthMetricService.computeDailyStepTarget({
        profile,
        workoutTitle: SYNTHETIC_TITLES[dayType],
      });
      return {
        day,
        date: targetDate,
        dayType,
        targetSteps: computed.targetSteps,
        baseSteps: computed.baseSteps,
        bmiValue: computed.bmiValue,
        bmiCategory: computed.bmiCategory,
        context: computed.context,
        reason: computed.reason,
        policyVersion: computed.policyVersion,
      };
    });
  }

  async generate({
    clientId,
    trainerId,
    weekStart: requestedWeekStart = null,
    weekNumber: requestedWeekNumber = null,
    notes = null,
    requestedBy = null,
    publishMode = 'auto',
    startToday = false,
  }) {
    if (!clientId) throw new ApiError(400, 'clientId wajib diisi');

    const personalization = await catalogRepository.getPersonalization(clientId);
    if (!personalization) {
      throw new ApiError(404, 'Profil klien belum lengkap untuk generate plan');
    }

    const weekStart = await this.resolveWeekStart(
      clientId,
      requestedWeekStart,
      startToday
    );
    const existingPlan = await weeklyPlanRepository.findByClientAndWeekStart(clientId, weekStart);
    if (existingPlan) {
      throw new ApiError(
        409,
        `Plan untuk minggu ${weekStart} sudah ada. Gunakan edit/revisi, atau hapus dulu jika masih draft.`
      );
    }

    const planCount = await weeklyPlanRepository.countByClientId(clientId);
    const isFirstWeek = planCount === 0;

    // Week 1 boleh dibuat tanpa trainer (onboarding mandiri). Week 2+
    // membutuhkan trainer yang sudah terhubung dengan klien.
    if (!trainerId && !isFirstWeek) {
      throw new ApiError(
        400,
        'trainerId wajib diisi untuk plan minggu ke-2 dan seterusnya'
      );
    }

    const weekNumber = requestedWeekNumber
      ? Number(requestedWeekNumber)
      : (await weeklyPlanRepository.findMaxWeekNumber(clientId)) + 1;
    const weekEnd = addDays(weekStart, 6);

    const job = await aiGenerationJobRepository.create({
      clientId,
      requestedBy: requestedBy || trainerId || clientId,
      weekNumber,
      weekStart,
      status: 'QUEUED',
    });

    try {
      await aiGenerationJobRepository.markGenerating(job.id);

      const nutritionTargets = healthMetricService.computeNutritionTargets(personalization);
      const stepTargetPlan = this.buildStepTargetPlan(
        personalization,
        weekStart,
        personalization.workout_frequency
      );

      const exercises = await catalogRepository.getExercises({
        equipmentAccess: personalization.equipment_access,
        experienceLevel: personalization.experience_level,
        injuries: personalization.injuries,
        limit: 70,
      });
      const foods = await catalogRepository.getFoods({
        dietaryPattern: personalization.dietary_pattern,
        halalRequired: personalization.halal_required,
        allergies: personalization.allergies,
        intolerances: personalization.food_intolerances,
        dislikes: personalization.food_dislikes,
        limit: 90,
      });

      if (exercises.length === 0) {
        throw new ApiError(422, 'Katalog exercise kosong setelah filter profil klien');
      }
      if (foods.length === 0) {
        throw new ApiError(422, 'Katalog makanan kosong setelah filter alergi/diet klien');
      }

      const systemPrompt = promptBuilder.buildSystemPrompt();
      const userPrompt = promptBuilder.buildUserPrompt({
        personalization,
        exercises,
        foods,
        stepTargets: stepTargetPlan.map((entry) => ({
          day: entry.day,
          date: entry.date,
          target_steps: entry.targetSteps,
          note: 'Target dihitung server, jangan diubah.',
        })),
        nutritionTargets,
        weekStart,
        weekNumber,
        notes,
      });

      const { data, meta } = await openAiClient.generateWeeklyPlan({
        systemPrompt,
        userPrompt,
        schema: WEEKLY_PLAN_SCHEMA,
      });

      const exerciseMap = new Map(exercises.map((item) => [item.exerciseId, item]));
      const foodMap = new Map(
        foods.map((item) => [
          item.foodId,
          {
            ...item,
            calories_per_100g: item.per100g.calories,
            protein_g_per_100g: item.per100g.proteinG,
            carbs_g_per_100g: item.per100g.carbsG,
            fat_g_per_100g: item.per100g.fatG,
          },
        ])
      );

      const validated = planValidator.validate({
        plan: data,
        exerciseMap,
        foodMap,
        personalization,
        nutritionTargets,
      });

      const publishAt = this.computePublishAt(weekStart);
      // Week 1 selalu auto-publish setelah validasi, termasuk saat dipanggil
      // scheduler dengan mode "schedule". Week 2+ mengikuti jadwal Senin 06:00.
      const shouldPublishNow = isFirstWeek || (
        publishMode !== 'schedule'
        && (publishMode === 'now' || isPast(publishAt))
      );

      const editLockedAt = isFirstWeek
        ? `${weekEnd} 23:59:59`
        : `${weekStart} 23:59:59`;

      const aiMeta = {
        ...meta,
        weekStart,
        weekNumber,
        stepPolicyVersion: 'v1',
        nutritionTargets,
        candidateCounts: { exercises: exercises.length, foods: foods.length },
        generatedAt: new Date().toISOString(),
      };

      const plan = await weeklyPlanService.create({
        clientId,
        trainerId,
        weekNumber,
        startDate: weekStart,
        endDate: weekEnd,
        status: 'DRAFT',
        reviewState: 'PENDING_REVIEW',
        publishAt,
        reviewDeadlineAt: `${weekStart} 23:59:59`,
        editLockedAt,
        aiMeta,
        aiRawResponse: {
          model_output: data,
          provider_meta: meta,
          validation: {
            coachSummary: validated.coachSummary,
            dailyCalorieTarget: validated.dailyCalorieTarget,
          },
        },
        evalMessage: validated.coachSummary || null,
        workoutPlans: validated.workouts.map((entry) => ({
          day: entry.day,
          title: entry.title,
          items: entry.items.map((item) => ({
            exerciseId: item.exerciseId,
            exerciseName: item.exerciseName,
            sets: item.sets,
            reps: item.reps,
            restSeconds: item.restSeconds,
            notes: item.notes,
            orderIndex: item.orderIndex,
          })),
        })),
        mealPlans: validated.meals.map((entry) => ({
          day: entry.day,
          targetCalories: entry.targetCalories,
          targetProtein: entry.targetProtein,
          targetCarbs: entry.targetCarbs,
          targetFats: entry.targetFats,
          items: entry.items.map((item) => ({
            foodId: item.foodId,
            mealCategory: item.mealCategory,
            foodName: item.foodName,
            portionDescription: item.portionDescription,
            portionG: item.portionG,
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fats: item.fats,
          })),
        })),
      });

      // Target langkah server-authoritative berdasarkan workout yang benar-benar dibuat.
      await dailyStepTargetService.ensureWeekTargets(clientId, plan);

      let finalPlan;
      if (shouldPublishNow) {
        finalPlan = await weeklyPlanService.publish(plan.id, {
          publishedBy: trainerId,
          reviewState: isFirstWeek ? 'AUTO_WEEK1' : 'AI_PUBLISHED_PENDING_EDIT',
        });
      } else {
        finalPlan = await weeklyPlanService.schedule(plan.id, {
          publishAt,
          reviewDeadlineAt: `${weekStart} 23:59:59`,
          editLockedAt,
        });
      }

      await aiGenerationJobRepository.update(job.id, {
        status: 'READY',
        weeklyPlanId: plan.id,
        aiMeta,
      });

      return {
        jobId: job.id,
        plan: finalPlan,
        stepTargets: await dailyStepTargetService.list(clientId, weekStart, weekEnd),
        autoPublished: Boolean(shouldPublishNow),
        weekNumber,
        weekStart,
      };
    } catch (err) {
      await aiGenerationJobRepository.update(job.id, {
        status: 'FAILED',
        errorMessage: String(err.message || err).slice(0, 2000),
      });
      throw err;
    }
  }

  computePublishAt(weekStart) {
    const [year, month, day] = weekStart.split('-').map(Number);
    const date = new Date(year, month - 1, day, 6, 0, 0, 0);
    return `${dateString(date)} 06:00:00`;
  }

  /**
   * Dipakai scheduler Senin 00:10-05:00. Hanya membuat plan untuk klien
   * yang punya trainer dan belum punya plan minggu depan.
   */
  async generateForEligibleClients({ weekStart = null, limit = 10 } = {}) {
    const targetWeekStart = weekStart || addDays(startOfWeekMonday(dateString()), 7);
    const clients = await this.findEligibleClients(targetWeekStart, limit);
    const results = [];

    for (const client of clients) {
      try {
        const existingJob = await aiGenerationJobRepository.findLatestByClientAndWeekStart(
          client.client_id,
          targetWeekStart
        );
        // Job apa pun (termasuk FAILED) dilewati supaya scheduler tidak
        // memanggil OpenAI berulang setiap menit. Retry manual lewat endpoint.
        if (existingJob) {
          results.push({
            clientId: client.client_id,
            skipped: true,
            reason: `job_${existingJob.status.toLowerCase()}`,
          });
          continue;
        }

        const result = await this.generate({
          clientId: client.client_id,
          trainerId: client.trainer_id,
          requestedBy: client.trainer_id,
          weekStart: targetWeekStart,
          publishMode: 'schedule',
        });
        results.push({ clientId: client.client_id, planId: result.plan.id, ok: true });
      } catch (err) {
        results.push({ clientId: client.client_id, ok: false, error: err.message });
      }
    }

    return results;
  }

  async findEligibleClients(weekStart, limit) {
    const pool = require('../../src/config/database');
    const [rows] = await pool.execute(
      `SELECT u.id AS client_id, MIN(tc.trainer_id) AS trainer_id
         FROM users u
         JOIN trainer_clients tc ON tc.client_id = u.id
         JOIN health_profiles hp ON hp.user_id = u.id
        WHERE u.role = 'CLIENT'
          AND NOT EXISTS (
            SELECT 1 FROM weekly_plans wp
             WHERE wp.client_id = u.id AND wp.start_date = ?
          )
        GROUP BY u.id
        ORDER BY u.created_at ASC
        LIMIT ?`,
      [weekStart, Number(limit)]
    );
    return rows;
  }
}

module.exports = new WeeklyPlanGenerator();
