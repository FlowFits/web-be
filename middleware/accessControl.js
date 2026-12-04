const trainerClientRepository = require('../repositories/TrainerClientRepository');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const mealPlanRepository = require('../repositories/MealPlanRepository');
const dailyLogRepository = require('../repositories/DailyLogRepository');
const { ApiError } = require('./errorHandler');
const { isPast } = require('../src/utils/time');

const isPlanPublished = (plan) => Boolean(
  plan
  && ['APPROVED', 'OVERRIDDEN'].includes(plan.status)
  && plan.published_at
  && isPast(plan.published_at)
);

const isTrainerOfClient = async (trainerId, clientId) => {
  const relation = await trainerClientRepository.findRelationship(trainerId, clientId);
  return Boolean(relation && relation.is_active);
};

// Klien hanya boleh akses dirinya sendiri. Trainer hanya boleh akses klien binaannya. Admin boleh akses semua.
const assertClientAccess = async (req, clientId) => {
  if (!clientId) throw new ApiError(400, 'clientId wajib diisi');

  if (req.user.id === clientId || req.user.role === 'ADMIN') return;

  if (req.user.role === 'TRAINER' && (await isTrainerOfClient(req.user.id, clientId))) {
    return;
  }

  throw new ApiError(403, 'Anda tidak memiliki akses ke data klien ini');
};

// User boleh akses dirinya sendiri; ADMIN boleh akses semua; TRAINER hanya klien binaannya.
const assertSelfOrTrainer = async (req, targetUserId) => {
  if (req.user.id === targetUserId || req.user.role === 'ADMIN') return;
  if (req.user.role === 'TRAINER' && (await isTrainerOfClient(req.user.id, targetUserId))) {
    return;
  }
  throw new ApiError(403, 'Anda tidak memiliki akses ke data akun ini');
};

const loadWeeklyPlan = async (id) => {
  const plan = await weeklyPlanRepository.findById(id);
  if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
  return plan;
};

const assertWeeklyPlanIdAccess = async (req, weeklyPlanId) => {
  const plan = await loadWeeklyPlan(weeklyPlanId);
  await assertClientAccess(req, plan.client_id);

  // Client hanya boleh melihat plan yang sudah benar-benar dipublish.
  // Trainer tetap boleh melihat DRAFT untuk review.
  if (req.user.role === 'CLIENT' && !isPlanPublished(plan)) {
    throw new ApiError(404, 'Weekly plan tidak ditemukan');
  }

  return plan;
};

const assertWorkoutPlanIdAccess = async (req, workoutPlanId) => {
  const workoutPlan = await workoutPlanRepository.findById(workoutPlanId);
  if (!workoutPlan) throw new ApiError(404, 'Workout plan tidak ditemukan');
  await assertWeeklyPlanIdAccess(req, workoutPlan.weekly_plan_id);
  return workoutPlan;
};

const assertMealPlanIdAccess = async (req, mealPlanId) => {
  const mealPlan = await mealPlanRepository.findById(mealPlanId);
  if (!mealPlan) throw new ApiError(404, 'Meal plan tidak ditemukan');
  await assertWeeklyPlanIdAccess(req, mealPlan.weekly_plan_id);
  return mealPlan;
};

const assertDailyLogIdAccess = async (req, dailyLogId) => {
  const dailyLog = await dailyLogRepository.findById(dailyLogId);
  if (!dailyLog) throw new ApiError(404, 'Daily log tidak ditemukan');
  await assertClientAccess(req, dailyLog.client_id);
  return dailyLog;
};

module.exports = {
  isTrainerOfClient,
  assertClientAccess,
  assertSelfOrTrainer,
  assertWeeklyPlanIdAccess,
  assertWorkoutPlanIdAccess,
  assertMealPlanIdAccess,
  assertDailyLogIdAccess,
};
