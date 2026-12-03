const dailyLogRepository = require('../repositories/DailyLogRepository');
const dailyWorkoutLogRepository = require('../repositories/DailyWorkoutLogRepository');
const dailyMealLogRepository = require('../repositories/DailyMealLogRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
const userRepository = require('../repositories/UserRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const mealPlanRepository = require('../repositories/MealPlanRepository');
const customMealRepository = require('../repositories/CustomMealRepository');
const trainerClientRepository = require('../repositories/TrainerClientRepository');
const dailyStepTargetService = require('./DailyStepTargetService');
const weeklyReportService = require('./WeeklyReportService');
const { ApiError } = require('../middleware/errorHandler');
const { isPast, dateOnly } = require('../src/utils/time');

const isPlanPublished = (plan) => Boolean(
  plan
  && ['APPROVED', 'OVERRIDDEN'].includes(plan.status)
  && plan.published_at
  && isPast(plan.published_at)
);

class DailyLogService {
  async getByClientAndDate(clientId, logDate) {
    const log = await dailyLogRepository.findByClientAndDate(clientId, logDate);
    if (!log) return null;
    return this.enrich(log);
  }

  async getByClientId(clientId, startDate, endDate) {
    const logs = await dailyLogRepository.findByClientId(clientId, startDate, endDate);
    return Promise.all(logs.map(l => this.enrich(l)));
  }

  async getRecentByClientId(clientId, days = 7) {
    const logs = await dailyLogRepository.findRecentByClientId(clientId, days);
    return Promise.all(logs.map(l => this.enrich(l)));
  }

  async upsert(clientId, data) {
    const log = await dailyLogRepository.upsert({ clientId, ...data });
    return this.enrich(log);
  }

  async logWorkout(dailyLogId, workoutItemId, isCompleted, { requirePublished = false } = {}) {
    const log = await dailyLogRepository.findById(dailyLogId);
    if (!log) throw new ApiError(404, 'Daily log tidak ditemukan');

    const planInfo = await workoutItemRepository.findPlanInfoByItemId(workoutItemId);
    if (!planInfo) throw new ApiError(404, 'Workout item tidak ditemukan');
    if (planInfo.client_id !== log.client_id) {
      throw new ApiError(403, 'Workout item bukan milik plan klien ini');
    }
    if (requirePublished && !isPlanPublished(planInfo)) {
      throw new ApiError(404, 'Workout item tidak ditemukan');
    }

    const result = await dailyWorkoutLogRepository.upsert({ dailyLogId, workoutItemId, isCompleted });
    return { ...result, is_completed: Boolean(result.is_completed) };
  }

  async logMeal(dailyLogId, mealItemId, isCompleted, { requirePublished = false } = {}) {
    const log = await dailyLogRepository.findById(dailyLogId);
    if (!log) throw new ApiError(404, 'Daily log tidak ditemukan');

    const planInfo = await mealItemRepository.findPlanInfoByItemId(mealItemId);
    if (!planInfo) throw new ApiError(404, 'Meal item tidak ditemukan');
    if (planInfo.client_id !== log.client_id) {
      throw new ApiError(403, 'Meal item bukan milik plan klien ini');
    }
    if (requirePublished && !isPlanPublished(planInfo)) {
      throw new ApiError(404, 'Meal item tidak ditemukan');
    }

    const result = await dailyMealLogRepository.upsert({ dailyLogId, mealItemId, isCompleted });
    return { ...result, is_completed: Boolean(result.is_completed) };
  }

  async getWorkoutProgress(dailyLogId) {
    const logs = await dailyWorkoutLogRepository.findByDailyLogId(dailyLogId);
    const total = logs.length;
    const completed = logs.filter(l => l.is_completed).length;
    return { total, completed, percentage: total > 0 ? Math.round((completed / total) * 100) : 0, items: logs };
  }

  async getMealProgress(dailyLogId) {
    const logs = await dailyMealLogRepository.findByDailyLogId(dailyLogId);
    const total = logs.length;
    const completed = logs.filter(l => l.is_completed).length;
    return { total, completed, percentage: total > 0 ? Math.round((completed / total) * 100) : 0, items: logs };
  }

  async getClientStats(clientId, days = 30) {
    const weightHistory = await dailyLogRepository.getWeightHistory(clientId, days);
    const stepHistory = await dailyLogRepository.getStepHistory(clientId, days);

    const totalSteps = stepHistory.reduce((sum, s) => sum + (s.step_count || 0), 0);
    const avgSteps = stepHistory.length > 0 ? Math.round(totalSteps / stepHistory.length) : 0;

    return {
      weightHistory,
      stepHistory,
      totalSteps,
      avgSteps,
      daysTracked: stepHistory.length,
    };
  }

  async getToday(clientId, date) {
    const user = await userRepository.findById(clientId);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');

    const trainerLinks = await trainerClientRepository.findByClientId(clientId);
    const trainer = trainerLinks[0]
      ? {
          id: trainerLinks[0].trainer_id,
          name: trainerLinks[0].trainer_name,
          email: trainerLinks[0].trainer_email,
        }
      : null;

    // 1. Ensure daily log exists for this date
    let dailyLog = await dailyLogRepository.findByClientAndDate(clientId, date);
    if (!dailyLog) {
      dailyLog = await dailyLogRepository.create({ clientId, logDate: date, stepCount: 0 });
    }

    // 2. Determine Day of Week (UTC)
    const [year, month, dayNum] = date.split('-').map(Number);
    const d = new Date(Date.UTC(year, month - 1, dayNum));
    const dayNames = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
    const dayOfWeek = dayNames[d.getUTCDay()];

    // 3. Find Weekly Plan — client hanya boleh melihat plan yang sudah published.
    const weeklyPlan = await weeklyPlanRepository.findByClientAndDate(clientId, date, {
      publishedOnly: true,
    });

    let stepTarget = null;
    try {
      stepTarget = await dailyStepTargetService.getOrCreate(clientId, date, { weeklyPlan });
    } catch (err) {
      // Target langkah wajib tampil. Kalau perhitungan/persistensi gagal,
      // pakai fallback aman supaya /today tidak kehilangan field target.
      stepTarget = {
        targetSteps: 8000,
        source: 'FALLBACK',
        reason: 'Default sementara karena target langkah gagal dihitung',
      };
    }

    const customMeals = await customMealRepository.findByDailyLogId(dailyLog.id);
    const formattedCustomMeals = customMeals.map((cm) => ({
      id: cm.id,
      clientId: cm.client_id,
      dailyLogId: cm.daily_log_id,
      mealCategory: cm.meal_category,
      source: cm.source || 'manual',
      foodId: cm.food_id || null,
      estimateCacheId: cm.estimate_cache_id || null,
      isSubstitute: Boolean(cm.is_substitute),
      foodName: cm.food_name,
      portionDescription: cm.portion_description || null,
      portionG: cm.portion_g != null ? Number(cm.portion_g) : null,
      calories: Number(cm.calories) || 0,
      protein: Number(cm.protein) || 0,
      carbs: Number(cm.carbs) || 0,
      fats: Number(cm.fats) || 0,
      loggedAt: cm.logged_at,
    }));

    const substitutedCategories = [
      ...new Set(
        formattedCustomMeals
          .filter((cm) => cm.isSubstitute)
          .map((cm) => cm.mealCategory)
      ),
    ];

    let workoutData = null;
    let mealData = null;
    let weeklySummary = null;

    if (weeklyPlan) {
      let latestReport = null;
      try {
        const reports = await weeklyReportService.getByPlanId(weeklyPlan.id);
        latestReport = reports[0] || null;
      } catch {
        latestReport = null;
      }

      weeklySummary = {
        id: weeklyPlan.id,
        weekNumber: weeklyPlan.week_number,
        startDate: dateOnly(weeklyPlan.start_date),
        endDate: dateOnly(weeklyPlan.end_date),
        status: weeklyPlan.status,
        reviewState: weeklyPlan.review_state || null,
        publishedAt: weeklyPlan.published_at || null,
        editLockedAt: weeklyPlan.edit_locked_at || null,
        version: Number(weeklyPlan.published_version || 0),
        evalMessage: weeklyPlan.eval_message || null,
        report: latestReport,
      };

      // 4. Workout Plan & Items for this day
      const workoutPlan = await workoutPlanRepository.findByWeeklyPlanIdAndDay(weeklyPlan.id, dayOfWeek);
      if (workoutPlan) {
        const workoutItems = await workoutItemRepository.findByWorkoutPlanId(workoutPlan.id);
        const workoutLogs = await dailyWorkoutLogRepository.findByDailyLogId(dailyLog.id);
        const workoutLogMap = new Map(workoutLogs.map((l) => [l.workout_item_id, l]));

        const items = workoutItems.map((item) => {
          const log = workoutLogMap.get(item.id);
          return {
            id: item.id,
            workoutPlanId: item.workout_plan_id,
            exerciseId: item.exercise_id || null,
            exerciseName: item.exercise_name,
            sets: item.sets,
            reps: item.reps,
            restSeconds: item.rest_seconds != null ? Number(item.rest_seconds) : null,
            recommendedWeight: item.recommended_weight ? Number(item.recommended_weight) : null,
            notes: item.notes || null,
            orderIndex: item.order_index,
            isCompleted: Boolean(log && log.is_completed),
            completedAt: log ? log.completed_at : null,
          };
        });

        const completed = items.filter((i) => i.isCompleted).length;
        const total = items.length;
        const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

        workoutData = {
          planId: workoutPlan.id,
          title: workoutPlan.title,
          day: workoutPlan.day,
          total,
          completed,
          percentage,
          items,
        };
      }

      // 5. Meal Plan & Items for this day
      const mealPlan = await mealPlanRepository.findByWeeklyPlanIdAndDay(weeklyPlan.id, dayOfWeek);

      if (mealPlan) {
        const mealItems = await mealItemRepository.findByMealPlanId(mealPlan.id);
        const mealLogs = await dailyMealLogRepository.findByDailyLogId(dailyLog.id);
        const mealLogMap = new Map(mealLogs.map((l) => [l.meal_item_id, l]));

        const items = mealItems.map((item) => {
          const log = mealLogMap.get(item.id);
          return {
            id: item.id,
            mealPlanId: item.meal_plan_id,
            foodId: item.food_id || null,
            mealCategory: item.meal_category,
            foodName: item.food_name,
            portionDescription: item.portion_description || null,
            portionG: item.portion_g != null ? Number(item.portion_g) : null,
            calories: Number(item.calories) || 0,
            protein: Number(item.protein) || 0,
            carbs: Number(item.carbs) || 0,
            fats: Number(item.fats) || 0,
            isCompleted: Boolean(log && log.is_completed),
            completedAt: log ? log.completed_at : null,
          };
        });

        const completed = items.filter((i) => i.isCompleted).length;
        const total = items.length;
        const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

        // Hitung makronutrien yang telah dikonsumsi (makanan rencana yang selesai + seluruh makanan kustom)
        const completedItems = items.filter((i) => i.isCompleted);
        let consumedCalories = completedItems.reduce((sum, i) => sum + i.calories, 0);
        let consumedProtein = completedItems.reduce((sum, i) => sum + i.protein, 0);
        let consumedCarbs = completedItems.reduce((sum, i) => sum + i.carbs, 0);
        let consumedFats = completedItems.reduce((sum, i) => sum + i.fats, 0);

        for (const cm of formattedCustomMeals) {
          consumedCalories += cm.calories;
          consumedProtein += cm.protein;
          consumedCarbs += cm.carbs;
          consumedFats += cm.fats;
        }

        const targets = {
          calories: Number(mealPlan.target_calories) || 0,
          protein: Number(mealPlan.target_protein) || 0,
          carbs: Number(mealPlan.target_carbs) || 0,
          fats: Number(mealPlan.target_fats) || 0,
        };

        const consumed = {
          calories: consumedCalories,
          protein: consumedProtein,
          carbs: consumedCarbs,
          fats: consumedFats,
        };

        const macroPercentages = {
          calories: targets.calories > 0 ? Math.round((consumed.calories / targets.calories) * 100) : 0,
          protein: targets.protein > 0 ? Math.round((consumed.protein / targets.protein) * 100) : 0,
          carbs: targets.carbs > 0 ? Math.round((consumed.carbs / targets.carbs) * 100) : 0,
          fats: targets.fats > 0 ? Math.round((consumed.fats / targets.fats) * 100) : 0,
        };

        mealData = {
          planId: mealPlan.id,
          day: mealPlan.day,
          targetCalories: targets.calories,
          targetProtein: targets.protein,
          targetCarbs: targets.carbs,
          targetFats: targets.fats,
          total,
          completed,
          percentage,
          items,
          customMeals: formattedCustomMeals,
          substitutedCategories,
          macroSummary: {
            targets,
            consumed,
            percentages: macroPercentages,
          },
        };
      }
    }

    if (!mealData && formattedCustomMeals.length > 0) {
      // Tidak ada meal plan terjadwal (atau belum ada weekly plan published) tapi ada custom meals yang dicatat
      const consumedCalories = formattedCustomMeals.reduce((sum, i) => sum + i.calories, 0);
      const consumedProtein = formattedCustomMeals.reduce((sum, i) => sum + i.protein, 0);
      const consumedCarbs = formattedCustomMeals.reduce((sum, i) => sum + i.carbs, 0);
      const consumedFats = formattedCustomMeals.reduce((sum, i) => sum + i.fats, 0);

      mealData = {
        planId: null,
        day: dayOfWeek,
        targetCalories: 0,
        targetProtein: 0,
        targetCarbs: 0,
        targetFats: 0,
        total: formattedCustomMeals.length,
        completed: formattedCustomMeals.length,
        percentage: 100,
        items: [],
        customMeals: formattedCustomMeals,
        substitutedCategories,
        macroSummary: {
          targets: { calories: 0, protein: 0, carbs: 0, fats: 0 },
          consumed: { calories: consumedCalories, protein: consumedProtein, carbs: consumedCarbs, fats: consumedFats },
          percentages: { calories: 0, protein: 0, carbs: 0, fats: 0 },
        },
      };
    }

    const stepCount = Number(dailyLog.step_count) || 0;
    const targetSteps = stepTarget ? Number(stepTarget.targetSteps) : null;
    const stepPercentage = targetSteps && targetSteps > 0
      ? Math.round((stepCount / targetSteps) * 100)
      : null;

    return {
      date,
      user: {
        id: user.id,
        fullName: user.full_name,
      },
      dailyLog: {
        id: dailyLog.id,
        loggedWeight: dailyLog.logged_weight ? Number(dailyLog.logged_weight) : null,
        stepCount,
        notes: dailyLog.notes || null,
      },
      stepTarget: targetSteps,
      stepPercentage,
      stepScored: false,
      stepTargetSource: stepTarget ? stepTarget.source : null,
      stepTargetReason: stepTarget ? stepTarget.reason : null,
      workout: workoutData,
      meal: mealData,
      weeklySummary,
      trainer,
    };
  }

  async enrich(log) {
    const workoutLogs = await dailyWorkoutLogRepository.findByDailyLogId(log.id);
    const mealLogs = await dailyMealLogRepository.findByDailyLogId(log.id);

    const workoutTotal = workoutLogs.length;
    const workoutCompleted = workoutLogs.filter(l => l.is_completed).length;
    const mealTotal = mealLogs.length;
    const mealCompleted = mealLogs.filter(l => l.is_completed).length;

    return {
      ...log,
      workoutProgress: {
        total: workoutTotal,
        completed: workoutCompleted,
        percentage: workoutTotal > 0 ? Math.round((workoutCompleted / workoutTotal) * 100) : 0,
      },
      mealProgress: {
        total: mealTotal,
        completed: mealCompleted,
        percentage: mealTotal > 0 ? Math.round((mealCompleted / mealTotal) * 100) : 0,
      },
      workoutLogs,
      mealLogs,
    };
  }
}

module.exports = new DailyLogService();
