const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const mealPlanRepository = require('../repositories/MealPlanRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
const workoutPlanService = require('./WorkoutPlanService');
const mealPlanService = require('./MealPlanService');
const { withTransaction } = require('../src/config/database');
const { ApiError } = require('../middleware/errorHandler');

class WeeklyPlanService {
  async getById(id) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    return this.enrich(plan);
  }

  async getByClientId(clientId, limit = 10) {
    const plans = await weeklyPlanRepository.findByClientId(clientId, limit);
    return Promise.all(plans.map(p => this.enrich(p)));
  }

  async getActiveByClientId(clientId) {
    const plan = await weeklyPlanRepository.findActiveByClientId(clientId);
    if (!plan) return null;
    return this.enrich(plan);
  }

  async getByTrainerId(trainerId) {
    const plans = await weeklyPlanRepository.findByTrainerId(trainerId);
    return Promise.all(plans.map(p => this.enrich(p)));
  }

  async create(data) {
    const { workoutPlans = [], mealPlans = [], ...planData } = data;

    return withTransaction(async () => {
      const plan = await weeklyPlanRepository.create(planData);

      for (const workoutPlan of workoutPlans) {
        await workoutPlanService.create({ ...workoutPlan, weeklyPlanId: plan.id });
      }

      for (const mealPlan of mealPlans) {
        await mealPlanService.create({ ...mealPlan, weeklyPlanId: plan.id });
      }

      return this.enrich(plan);
    });
  }

  async approve(id, trainerId) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    if (plan.status === 'APPROVED') throw new ApiError(400, 'Plan sudah di-approve');
    return weeklyPlanRepository.updateStatus(id, 'APPROVED');
  }

  async override(id, trainerId, updates) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    return weeklyPlanRepository.update(id, { ...updates, status: 'OVERRIDDEN' });
  }

  async addEvaluation(id, evalMessage) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    return weeklyPlanRepository.update(id, { evalMessage });
  }

  async delete(id) {
    return withTransaction(async () => {
      const plan = await weeklyPlanRepository.findById(id);
      if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

      const workoutPlans = await workoutPlanRepository.findByWeeklyPlanId(id);
      for (const wp of workoutPlans) {
        await workoutItemRepository.deleteByWorkoutPlanId(wp.id);
      }
      await workoutPlanRepository.deleteByWeeklyPlanId(id);

      const mealPlans = await mealPlanRepository.findByWeeklyPlanId(id);
      for (const mp of mealPlans) {
        await mealItemRepository.deleteByMealPlanId(mp.id);
      }
      await mealPlanRepository.deleteByWeeklyPlanId(id);

      await weeklyPlanRepository.delete(id);
    });
  }

  async enrich(plan) {
    const workoutPlans = await workoutPlanRepository.findByWeeklyPlanId(plan.id);
    const mealPlans = await mealPlanRepository.findByWeeklyPlanId(plan.id);

    const enrichedWorkouts = [];
    for (const wp of workoutPlans) {
      const items = await workoutItemRepository.findByWorkoutPlanId(wp.id);
      enrichedWorkouts.push({ ...wp, items });
    }

    const enrichedMeals = [];
    for (const mp of mealPlans) {
      const items = await mealItemRepository.findByMealPlanId(mp.id);
      enrichedMeals.push({ ...mp, items });
    }

    return {
      ...plan,
      ai_raw_response: typeof plan.ai_raw_response === 'string' ? JSON.parse(plan.ai_raw_response) : plan.ai_raw_response,
      workoutPlans: enrichedWorkouts,
      mealPlans: enrichedMeals,
    };
  }
}

module.exports = new WeeklyPlanService();
