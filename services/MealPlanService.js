const mealPlanRepository = require('../repositories/MealPlanRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const { withTransaction } = require('../src/config/database');
const { ApiError } = require('../middleware/errorHandler');

const VALID_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const VALID_MEAL_TYPES = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];

class MealPlanService {
  async getById(id) {
    const plan = await mealPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Meal plan tidak ditemukan');
    return this.enrich(plan);
  }

  async getByWeeklyPlanId(weeklyPlanId) {
    const plans = await mealPlanRepository.findByWeeklyPlanId(weeklyPlanId);
    return Promise.all(plans.map((p) => this.enrich(p)));
  }

  async create({ weeklyPlanId, day, targetCalories, targetProtein, targetCarbs, targetFats, items = [] }) {
    this.validate({ day, targetCalories, targetProtein, targetCarbs, targetFats });

    return withTransaction(async () => {
      const plan = await mealPlanRepository.create({
        weeklyPlanId,
        day,
        targetCalories,
        targetProtein,
        targetCarbs,
        targetFats,
      });

      if (items.length > 0) {
        const createdItems = await mealItemRepository.bulkCreate(
          items.map((item) => ({
            mealPlanId: plan.id,
            foodId: item.foodId || null,
            mealCategory: item.mealCategory,
            foodName: item.foodName,
            portionDescription: item.portionDescription,
            portionG: item.portionG ?? null,
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fats: item.fats,
            versionAdded: 1,
          }))
        );
        return this.enrich({ ...plan, items: createdItems });
      }

      return this.enrich(plan);
    });
  }

  async updateItems(mealPlanId, items, { editedBy = null, reason = 'trainer_edit_meal' } = {}) {
    // Lazy require untuk menghindari circular dependency dengan WeeklyPlanService.
    const weeklyPlanService = require('./WeeklyPlanService');

    const plan = await mealPlanRepository.findById(mealPlanId);
    if (!plan) throw new ApiError(404, 'Meal plan tidak ditemukan');

    const weeklyPlan = await weeklyPlanRepository.findById(plan.weekly_plan_id);
    if (!weeklyPlan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

    await weeklyPlanService.assertDayEditable(weeklyPlan, plan.day);

    return withTransaction(async () => {
      const revisedPlan = await weeklyPlanService.beginRevision(weeklyPlan.id, {
        editedBy,
        reason,
      });

      await mealItemRepository.archiveByMealPlanId(mealPlanId);

      if (items.length > 0) {
        await mealItemRepository.bulkCreate(
          items.map((item) => ({
            mealPlanId,
            foodId: item.foodId || null,
            mealCategory: item.mealCategory,
            foodName: item.foodName,
            portionDescription: item.portionDescription,
            portionG: item.portionG ?? null,
            calories: item.calories,
            protein: item.protein,
            carbs: item.carbs,
            fats: item.fats,
            versionAdded: Number(revisedPlan.current_version || 1),
          }))
        );
      }

      await weeklyPlanService.snapshotVersion(revisedPlan, { editedBy, reason });

      return this.enrich(plan);
    });
  }

  async delete(id) {
    return withTransaction(async () => {
      const plan = await mealPlanRepository.findById(id);
      if (!plan) throw new ApiError(404, 'Meal plan tidak ditemukan');

      const weeklyPlan = await weeklyPlanRepository.findById(plan.weekly_plan_id);
      if (weeklyPlan) {
        const weeklyPlanService = require('./WeeklyPlanService');
        weeklyPlanService.assertEditable(weeklyPlan);
        if (weeklyPlan.published_at) {
          throw new ApiError(409, 'Plan yang sudah dipublish tidak boleh dihapus. Gunakan revisi.');
        }
      }

      await mealItemRepository.deleteByMealPlanId(id);
      await mealPlanRepository.delete(id);
    });
  }

  async enrich(plan) {
    const items = await mealItemRepository.findByMealPlanId(plan.id);
    return { ...plan, items };
  }

  validate(data) {
    if (data.day && !VALID_DAYS.includes(data.day)) {
      throw new ApiError(400, `day harus salah satu dari: ${VALID_DAYS.join(', ')}`);
    }
    if (data.targetCalories !== undefined && data.targetCalories <= 0) {
      throw new ApiError(400, 'targetCalories harus > 0');
    }
    if (data.targetProtein !== undefined && data.targetProtein <= 0) {
      throw new ApiError(400, 'targetProtein harus > 0');
    }
  }
}

module.exports = new MealPlanService();
