const dailyLogRepository = require('../repositories/DailyLogRepository');
const dailyWorkoutLogRepository = require('../repositories/DailyWorkoutLogRepository');
const dailyMealLogRepository = require('../repositories/DailyMealLogRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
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

    return dailyWorkoutLogRepository.upsert({ dailyLogId, workoutItemId, isCompleted });
  }

  async logMeal(dailyLogId, mealItemId, isCompleted) {
    const log = await dailyLogRepository.findById(dailyLogId);
    if (!log) throw new ApiError(404, 'Daily log tidak ditemukan');

    const itemClientId = await mealItemRepository.findClientIdByItemId(mealItemId);
    if (!itemClientId) throw new ApiError(404, 'Meal item tidak ditemukan');
    if (itemClientId !== log.client_id) {
      throw new ApiError(403, 'Meal item bukan milik plan klien ini');
    }

    return dailyMealLogRepository.upsert({ dailyLogId, mealItemId, isCompleted });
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
