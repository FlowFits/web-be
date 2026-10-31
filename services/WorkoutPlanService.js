const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const { withTransaction } = require('../src/config/database');
const { ApiError } = require('../middleware/errorHandler');

const VALID_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

class WorkoutPlanService {
  async getById(id) {
    const plan = await workoutPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Workout plan tidak ditemukan');
    return this.enrich(plan);
  }

  async getByWeeklyPlanId(weeklyPlanId) {
    const plans = await workoutPlanRepository.findByWeeklyPlanId(weeklyPlanId);
    return Promise.all(plans.map(p => this.enrich(p)));
  }

  async create({ weeklyPlanId, day, title, items = [] }) {
    this.validateDay(day);

    return withTransaction(async () => {
      const plan = await workoutPlanRepository.create({ weeklyPlanId, day, title });

      if (items.length > 0) {
        const createdItems = await workoutItemRepository.bulkCreate(
          items.map((item, idx) => ({
            workoutPlanId: plan.id,
            exerciseName: item.exerciseName,
            sets: item.sets,
            reps: item.reps,
            recommendedWeight: item.recommendedWeight,
            notes: item.notes,
            orderIndex: idx,
          }))
        );
        return this.enrich({ ...plan, items: createdItems });
      }

      return this.enrich(plan);
    });
  }

  async updateItems(workoutPlanId, items) {
    return withTransaction(async () => {
      await workoutItemRepository.deleteByWorkoutPlanId(workoutPlanId);
      if (items.length > 0) {
        await workoutItemRepository.bulkCreate(
          items.map((item, idx) => ({
            workoutPlanId,
            exerciseName: item.exerciseName,
            sets: item.sets,
            reps: item.reps,
            recommendedWeight: item.recommendedWeight,
            notes: item.notes,
            orderIndex: idx,
          }))
        );
      }
      const plan = await workoutPlanRepository.findById(workoutPlanId);
      return this.enrich(plan);
    });
  }

  async delete(id) {
    return withTransaction(async () => {
      const plan = await workoutPlanRepository.findById(id);
      if (!plan) throw new ApiError(404, 'Workout plan tidak ditemukan');
      await workoutItemRepository.deleteByWorkoutPlanId(id);
      await workoutPlanRepository.delete(id);
    });
  }

  async enrich(plan) {
    const items = await workoutItemRepository.findByWorkoutPlanId(plan.id);
    return { ...plan, items };
  }

  validateDay(day) {
    if (!VALID_DAYS.includes(day)) {
      throw new ApiError(400, `day harus salah satu dari: ${VALID_DAYS.join(', ')}`);
    }
  }
}

module.exports = new WorkoutPlanService();
