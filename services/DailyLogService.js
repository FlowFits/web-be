const dailyLogRepository = require('../repositories/DailyLogRepository');
const dailyWorkoutLogRepository = require('../repositories/DailyWorkoutLogRepository');
const dailyMealLogRepository = require('../repositories/DailyMealLogRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
const userRepository = require('../repositories/UserRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const mealPlanRepository = require('../repositories/MealPlanRepository');
const { ApiError } = require('../middleware/errorHandler');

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

  async logWorkout(dailyLogId, workoutItemId, isCompleted) {
    const log = await dailyLogRepository.findById(dailyLogId);
    if (!log) throw new ApiError(404, 'Daily log tidak ditemukan');

    const itemClientId = await workoutItemRepository.findClientIdByItemId(workoutItemId);
    if (!itemClientId) throw new ApiError(404, 'Workout item tidak ditemukan');
    if (itemClientId !== log.client_id) {
      throw new ApiError(403, 'Workout item bukan milik plan klien ini');
    }

    const result = await dailyWorkoutLogRepository.upsert({ dailyLogId, workoutItemId, isCompleted });
    return { ...result, is_completed: Boolean(result.is_completed) };
  }

  async logMeal(dailyLogId, mealItemId, isCompleted) {
    const log = await dailyLogRepository.findById(dailyLogId);
    if (!log) throw new ApiError(404, 'Daily log tidak ditemukan');

    const itemClientId = await mealItemRepository.findClientIdByItemId(mealItemId);
    if (!itemClientId) throw new ApiError(404, 'Meal item tidak ditemukan');
    if (itemClientId !== log.client_id) {
      throw new ApiError(403, 'Meal item bukan milik plan klien ini');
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

    // 3. Find Weekly Plan
    const weeklyPlan = await weeklyPlanRepository.findByClientAndDate(clientId, date);

    let workoutData = null;
    let mealData = null;
    let weeklySummary = null;

    if (weeklyPlan) {
      weeklySummary = {
        id: weeklyPlan.id,
        weekNumber: weeklyPlan.week_number,
        status: weeklyPlan.status,
        evalMessage: weeklyPlan.eval_message || null,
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
            exerciseName: item.exercise_name,
            sets: item.sets,
            reps: item.reps,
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
            mealCategory: item.meal_category,
            foodName: item.food_name,
            portionDescription: item.portion_description || null,
            calories: item.calories || 0,
            isCompleted: Boolean(log && log.is_completed),
            completedAt: log ? log.completed_at : null,
          };
        });

        const completed = items.filter((i) => i.isCompleted).length;
        const total = items.length;
        const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

        mealData = {
          planId: mealPlan.id,
          day: mealPlan.day,
          targetCalories: mealPlan.target_calories,
          targetProtein: mealPlan.target_protein,
          targetCarbs: mealPlan.target_carbs,
          targetFats: mealPlan.target_fats,
          total,
          completed,
          percentage,
          items,
        };
      }
    }

    return {
      date,
      user: {
        id: user.id,
        fullName: user.full_name,
      },
      dailyLog: {
        id: dailyLog.id,
        loggedWeight: dailyLog.logged_weight ? Number(dailyLog.logged_weight) : null,
        stepCount: dailyLog.step_count || 0,
        notes: dailyLog.notes || null,
      },
      workout: workoutData,
      meal: mealData,
      weeklySummary,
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
