const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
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
    return Promise.all(plans.map((p) => this.enrich(p)));
  }

  async create({ weeklyPlanId, day, title, items = [] }) {
    this.validateDay(day);

    // Lazy require untuk menghindari circular dependency.
    const weeklyPlanService = require('./WeeklyPlanService');
    const weeklyPlan = await weeklyPlanRepository.findById(weeklyPlanId);
    if (!weeklyPlan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    if (items.length > 0) {
      await weeklyPlanService.assertWorkoutDayAllowed(weeklyPlan, day);
    }

    return withTransaction(async () => {
      const plan = await workoutPlanRepository.create({ weeklyPlanId, day, title });

      if (items.length > 0) {
        const createdItems = await workoutItemRepository.bulkCreate(
          items.map((item, idx) => ({
            workoutPlanId: plan.id,
            exerciseId: item.exerciseId || null,
            exerciseName: item.exerciseName,
            sets: item.sets,
            reps: item.reps,
            restSeconds: item.restSeconds ?? null,
            recommendedWeight: item.recommendedWeight,
            notes: item.notes,
            orderIndex: idx,
            versionAdded: 1,
          }))
        );
        return this.enrich({ ...plan, items: createdItems });
      }

      return this.enrich(plan);
    });
  }

  async updateItems(workoutPlanId, items, { editedBy = null, reason = 'trainer_edit_workout' } = {}) {
    // Lazy require untuk menghindari circular dependency dengan WeeklyPlanService.
    const weeklyPlanService = require('./WeeklyPlanService');

    const plan = await workoutPlanRepository.findById(workoutPlanId);
    if (!plan) throw new ApiError(404, 'Workout plan tidak ditemukan');

    const weeklyPlan = await weeklyPlanRepository.findById(plan.weekly_plan_id);
    if (!weeklyPlan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

    await weeklyPlanService.assertDayEditable(weeklyPlan, plan.day);
    if (items.length > 0) {
      await weeklyPlanService.assertWorkoutDayAllowed(weeklyPlan, plan.day);
    }

    return withTransaction(async () => {
      const revisedPlan = await weeklyPlanService.beginRevision(weeklyPlan.id, {
        editedBy,
        reason,
      });

      await workoutItemRepository.archiveByWorkoutPlanId(workoutPlanId);

      if (items.length > 0) {
        await workoutItemRepository.bulkCreate(
          items.map((item, idx) => ({
            workoutPlanId,
            exerciseId: item.exerciseId || null,
            exerciseName: item.exerciseName,
            sets: item.sets,
            reps: item.reps,
            restSeconds: item.restSeconds ?? null,
            recommendedWeight: item.recommendedWeight,
            notes: item.notes,
            orderIndex: idx,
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
      const plan = await workoutPlanRepository.findById(id);
      if (!plan) throw new ApiError(404, 'Workout plan tidak ditemukan');

      const weeklyPlan = await weeklyPlanRepository.findById(plan.weekly_plan_id);
      if (weeklyPlan) {
        const weeklyPlanService = require('./WeeklyPlanService');
        weeklyPlanService.assertEditable(weeklyPlan);
        if (weeklyPlan.published_at) {
          throw new ApiError(409, 'Plan yang sudah dipublish tidak boleh dihapus. Gunakan revisi.');
        }
      }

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
