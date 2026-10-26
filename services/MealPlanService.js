const mealPlanRepository = require('../repositories/MealPlanRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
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
    return Promise.all(plans.map(p => this.enrich(p)));
  }

  async create({ weeklyPlanId, day, targetCalories, targetProtein, targetCarbs, targetFats, items = [] }) {
    this.validate({ day, targetCalories, targetProtein, targetCarbs, targetFats });

    return withTransaction(async () => {
      const plan = await mealPlanRepository.create({ weeklyPlanId, day, targetCalories, targetProtein, targetCarbs, targetFats });

      if (items.length > 0) {
        const createdItems = await mealItemRepository.bulkCreate(
          items.map(item => ({
            mealPlanId: plan.id,
            mealCategory: item.mealCategory,
            foodName: item.foodName,
            portionDescription: item.portionDescription,
            calories: item.calories,
          }))
        );
        return this.enrich({ ...plan, items: createdItems });
      }

      return this.enrich(plan);
    });
  }

  async updateItems(mealPlanId, items) {
    return withTransaction(async () => {
      await mealItemRepository.deleteByMealPlanId(mealPlanId);
      if (items.length > 0) {
        await mealItemRepository.bulkCreate(
          items.map(item => ({
            mealPlanId,
            mealCategory: item.mealCategory,
            foodName: item.foodName,
            portionDescription: item.portionDescription,
            calories: item.calories,
          }))
        );
      }
      const plan = await mealPlanRepository.findById(mealPlanId);
      return this.enrich(plan);
    });
  }

  async delete(id) {
    return withTransaction(async () => {
      const plan = await mealPlanRepository.findById(id);
      if (!plan) throw new ApiError(404, 'Meal plan tidak ditemukan');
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
