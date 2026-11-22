const express = require('express');
const router = express.Router();
const { ApiError } = require('../middleware/errorHandler');
const authMiddleware = require('../middleware/authMiddleware');
const { verifyRole } = require('../middleware/roleMiddleware');
const {
  assertClientAccess,
  assertSelfOrTrainer,
  assertWeeklyPlanIdAccess,
  assertWorkoutPlanIdAccess,
  assertMealPlanIdAccess,
  assertDailyLogIdAccess,
} = require('../middleware/accessControl');

const userService = require('../services/UserService');
const authService = require('../services/AuthService');
const healthProfileService = require('../services/HealthProfileService');
const clientPreferenceService = require('../services/ClientPreferenceService');
const weeklyPlanService = require('../services/WeeklyPlanService');
const workoutPlanService = require('../services/WorkoutPlanService');
const mealPlanService = require('../services/MealPlanService');
const dailyLogService = require('../services/DailyLogService');
const trainerClientService = require('../services/TrainerClientService');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
const customMealRepository = require('../repositories/CustomMealRepository');
const trainerInviteService = require('../services/TrainerInviteService');
const dailyLogRepository = require('../repositories/DailyLogRepository');

// Bungkus handler async -> error diteruskan ke error handler via next(error)
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const success = (res, message, data = null, statusCode = 200) =>
  res.status(statusCode).json({ status: 'success', message, data });

const trainerOnly = verifyRole('TRAINER');

// Semua route di bawah ini wajib token. Otorisasi role dipasang per route.
router.use(authMiddleware);

// ============================================================
// USERS
// ============================================================

router.get('/users', trainerOnly, asyncHandler(async (req, res) => {
  const users = await userService.getAll();
  success(res, 'Daftar user berhasil diambil', { users });
}));

router.get('/users/:id', asyncHandler(async (req, res) => {
  assertSelfOrTrainer(req, req.params.id);
  const user = await userService.getById(req.params.id);
  success(res, 'User berhasil diambil', { user });
}));

router.post('/users', trainerOnly, asyncHandler(async (req, res) => {
  const { email, password, fullName } = req.body;
  if (!email || !password || !fullName) {
    throw new ApiError(400, 'email, password, dan fullName wajib diisi');
  }
  // Role tidak boleh berasal dari body. Akun baru selalu CLIENT.
  const result = await authService.register({ email, password, fullName });
  success(res, 'User berhasil dibuat', result, 201);
}));

router.put('/users/:id', asyncHandler(async (req, res) => {
  assertSelfOrTrainer(req, req.params.id);
  const { fullName, avatarUrl, fcmToken } = req.body;
  if (!fullName && !avatarUrl && !fcmToken) {
    throw new ApiError(400, 'Minimal satu field (fullName, avatarUrl, fcmToken) harus diisi');
  }
  const user = await userService.update(req.params.id, { fullName, avatarUrl, fcmToken });
  success(res, 'User berhasil diperbarui', { user });
}));

router.delete('/users/:id', trainerOnly, asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) {
    throw new ApiError(400, 'Tidak dapat menghapus akun sendiri');
  }
  await userService.delete(req.params.id);
  success(res, 'User berhasil dihapus');
}));

// ============================================================
// HEALTH PROFILES
// ============================================================

router.get('/health-profile', asyncHandler(async (req, res) => {
  const { userId } = req.query;
  if (!userId) throw new ApiError(400, 'userId wajib diisi di query');
  await assertClientAccess(req, userId);
  const healthProfile = await healthProfileService.getByUserId(userId);
  success(res, 'Health profile berhasil diambil', { healthProfile });
}));

router.post('/health-profile', asyncHandler(async (req, res) => {
  const { userId, ...data } = req.body;
  if (!userId) throw new ApiError(400, 'userId wajib diisi');
  if (!data.currentWeight || !data.height || !data.goal) {
    throw new ApiError(400, 'currentWeight, height, dan goal wajib diisi');
  }
  await assertClientAccess(req, userId);
  const healthProfile = await healthProfileService.create(userId, data);
  success(res, 'Health profile berhasil dibuat', { healthProfile }, 201);
}));

router.put('/health-profile', asyncHandler(async (req, res) => {
  const { userId, ...data } = req.body;
  if (!userId) throw new ApiError(400, 'userId wajib diisi');
  if (!data.currentWeight || !data.height || !data.goal) {
    throw new ApiError(400, 'currentWeight, height, dan goal wajib diisi');
  }
  await assertClientAccess(req, userId);
  const healthProfile = await healthProfileService.upsert(userId, data);
  success(res, 'Health profile berhasil diperbarui', { healthProfile });
}));

router.delete('/health-profile', asyncHandler(async (req, res) => {
  const { userId } = req.query;
  if (!userId) throw new ApiError(400, 'userId wajib diisi di query');
  await assertClientAccess(req, userId);
  await healthProfileService.delete(userId);
  success(res, 'Health profile berhasil dihapus');
}));

// ============================================================
// CLIENT PREFERRENCES (data Step 2 & Step 3 onboarding mobile)
// ============================================================

router.get('/client-preferences', asyncHandler(async (req, res) => {
  const { userId } = req.query;
  if (!userId) throw new ApiError(400, 'userId wajib diisi di query');
  await assertClientAccess(req, userId);
  const preferences = await clientPreferenceService.getByUserId(userId);
  success(res, 'Preferensi klien berhasil diambil', { preferences });
}));

router.put('/client-preferences', asyncHandler(async (req, res) => {
  const { userId, ...data } = req.body;
  if (!userId) throw new ApiError(400, 'userId wajib diisi');
  await assertClientAccess(req, userId);
  const preferences = await clientPreferenceService.upsert(userId, data);
  success(res, 'Preferensi klien berhasil disimpan', { preferences });
}));

// ============================================================
// WEEKLY PLANS
// ============================================================

router.get('/weekly-plans', asyncHandler(async (req, res) => {
  const { clientId, trainerId } = req.query;

  if (req.user.role === 'CLIENT') {
    if (clientId && clientId !== req.user.id) {
      throw new ApiError(403, 'Anda hanya boleh melihat plan milik sendiri');
    }
    const weeklyPlans = await weeklyPlanService.getByClientId(
      req.user.id,
      Number(req.query.limit) || 10
    );
    return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
  }

  if (trainerId && trainerId !== req.user.id) {
    throw new ApiError(403, 'Anda hanya boleh melihat plan milik sendiri');
  }

  if (clientId) {
    await assertClientAccess(req, clientId);
    const weeklyPlans = await weeklyPlanService.getByClientId(
      clientId,
      Number(req.query.limit) || 10
    );
    return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
  }

  const weeklyPlans = await weeklyPlanService.getByTrainerId(req.user.id);
  return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
}));

router.post('/weekly-plans', trainerOnly, asyncHandler(async (req, res) => {
  const { clientId, weekNumber, startDate, endDate } = req.body;
  if (!clientId || !weekNumber || !startDate || !endDate) {
    throw new ApiError(400, 'clientId, weekNumber, startDate, dan endDate wajib diisi');
  }
  await assertClientAccess(req, clientId);
  const weeklyPlan = await weeklyPlanService.create({
    ...req.body,
    clientId,
    trainerId: req.user.id,
  });
  success(res, 'Weekly plan berhasil dibuat', { weeklyPlan }, 201);
}));

router.get('/weekly-plans/:id', asyncHandler(async (req, res) => {
  const weeklyPlan = await weeklyPlanService.getById(req.params.id);
  await assertClientAccess(req, weeklyPlan.client_id);
  success(res, 'Weekly plan berhasil diambil', { weeklyPlan });
}));

router.put('/weekly-plans/:id/override', trainerOnly, asyncHandler(async (req, res) => {
  const { trainerId, ...updates } = req.body;
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.override(req.params.id, req.user.id, updates);
  success(res, 'Weekly plan berhasil di-override', { weeklyPlan });
}));

router.patch('/weekly-plans/:id/approve', trainerOnly, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.approve(req.params.id, req.user.id);
  success(res, 'Weekly plan berhasil di-approve', { weeklyPlan });
}));

router.delete('/weekly-plans/:id', trainerOnly, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  await weeklyPlanService.delete(req.params.id);
  success(res, 'Weekly plan berhasil dihapus');
}));

// ============================================================
// TRAINER CLIENTS
// ============================================================

router.get('/trainer/clients', trainerOnly, asyncHandler(async (req, res) => {
  const clients = await trainerClientService.getTrainerClients(req.user.id);
  success(res, 'Daftar klien trainer berhasil diambil', { clients });
}));

router.post('/trainer/clients', trainerOnly, asyncHandler(async (req, res) => {
  const { clientId } = req.body;
  if (!clientId) throw new ApiError(400, 'clientId wajib diisi');
  const relation = await trainerClientService.addClient(req.user.id, clientId);
  success(res, 'Klien berhasil ditambahkan', { relation }, 201);
}));

router.delete('/trainer/clients/:clientId', trainerOnly, asyncHandler(async (req, res) => {
  await trainerClientService.removeClient(req.user.id, req.params.clientId);
  success(res, 'Klien berhasil dihapus dari trainer');
}));

router.post('/trainer/invites', trainerOnly, asyncHandler(async (req, res) => {
  const { clientEmail } = req.body;
  if (!clientEmail) throw new ApiError(400, 'clientEmail wajib diisi');
  const result = await trainerInviteService.createInvite(req.user.id, clientEmail);
  success(res, result.autoLinked ? 'Klien berhasil ditautkan langsung' : 'Undangan berhasil dibuat', result, 201);
}));

router.get('/trainer/invites', trainerOnly, asyncHandler(async (req, res) => {
  const invites = await trainerInviteService.getTrainerInvites(req.user.id);
  success(res, 'Daftar undangan berhasil diambil', { invites });
}));

router.post('/invites/accept', asyncHandler(async (req, res) => {
  const { inviteCode } = req.body;
  if (!inviteCode) throw new ApiError(400, 'inviteCode wajib diisi');
  const result = await trainerInviteService.acceptInvite(inviteCode, req.user.id);
  success(res, result.message, result);
}));

// ============================================================
// WORKOUT PLANS
// ============================================================

router.get('/workout-plans', asyncHandler(async (req, res) => {
  const { weeklyPlanId } = req.query;
  if (!weeklyPlanId) throw new ApiError(400, 'weeklyPlanId wajib diisi di query');
  await assertWeeklyPlanIdAccess(req, weeklyPlanId);
  const workoutPlans = await workoutPlanService.getByWeeklyPlanId(weeklyPlanId);
  success(res, 'Workout plans berhasil diambil', { workoutPlans });
}));

router.post('/workout-plans', trainerOnly, asyncHandler(async (req, res) => {
  const { weeklyPlanId, day, title } = req.body;
  if (!weeklyPlanId || !day || !title) {
    throw new ApiError(400, 'weeklyPlanId, day, dan title wajib diisi');
  }
  await assertWeeklyPlanIdAccess(req, weeklyPlanId);
  const workoutPlan = await workoutPlanService.create(req.body);
  success(res, 'Workout plan berhasil dibuat', { workoutPlan }, 201);
}));

router.get('/workout-plans/:id', asyncHandler(async (req, res) => {
  const workoutPlan = await assertWorkoutPlanIdAccess(req, req.params.id);
  const detailed = await workoutPlanService.getById(req.params.id);
  success(res, 'Workout plan berhasil diambil', { workoutPlan: detailed || workoutPlan });
}));

router.put('/workout-plans/:id/items', trainerOnly, asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items)) throw new ApiError(400, 'items harus berupa array');
  await assertWorkoutPlanIdAccess(req, req.params.id);
  const workoutPlan = await workoutPlanService.updateItems(req.params.id, items);
  success(res, 'Workout items berhasil diperbarui', { workoutPlan });
}));

router.delete('/workout-plans/:id', trainerOnly, asyncHandler(async (req, res) => {
  await assertWorkoutPlanIdAccess(req, req.params.id);
  await workoutPlanService.delete(req.params.id);
  success(res, 'Workout plan berhasil dihapus');
}));

// ============================================================
// WORKOUT ITEMS
// ============================================================

router.get('/workout-items', asyncHandler(async (req, res) => {
  const { workoutPlanId } = req.query;
  if (!workoutPlanId) throw new ApiError(400, 'workoutPlanId wajib diisi di query');
  await assertWorkoutPlanIdAccess(req, workoutPlanId);
  const workoutItems = await workoutItemRepository.findByWorkoutPlanId(workoutPlanId);
  success(res, 'Workout items berhasil diambil', { workoutItems });
}));

router.get('/workout-items/:id', asyncHandler(async (req, res) => {
  const workoutItem = await workoutItemRepository.findById(req.params.id);
  if (!workoutItem) throw new ApiError(404, 'Workout item tidak ditemukan');
  await assertWorkoutPlanIdAccess(req, workoutItem.workout_plan_id);
  success(res, 'Workout item berhasil diambil', { workoutItem });
}));

router.post('/workout-items', trainerOnly, asyncHandler(async (req, res) => {
  const { workoutPlanId, exerciseName, sets, reps } = req.body;
  if (!workoutPlanId || !exerciseName || !sets || !reps) {
    throw new ApiError(400, 'workoutPlanId, exerciseName, sets, dan reps wajib diisi');
  }
  await assertWorkoutPlanIdAccess(req, workoutPlanId);
  const workoutItem = await workoutItemRepository.create(req.body);
  success(res, 'Workout item berhasil dibuat', { workoutItem }, 201);
}));

router.delete('/workout-items/:id', trainerOnly, asyncHandler(async (req, res) => {
  const workoutItem = await workoutItemRepository.findById(req.params.id);
  if (!workoutItem) throw new ApiError(404, 'Workout item tidak ditemukan');
  await assertWorkoutPlanIdAccess(req, workoutItem.workout_plan_id);
  await workoutItemRepository.delete(req.params.id);
  success(res, 'Workout item berhasil dihapus');
}));

// ============================================================
// MEAL PLANS
// ============================================================

router.get('/meal-plans', asyncHandler(async (req, res) => {
  const { weeklyPlanId } = req.query;
  if (!weeklyPlanId) throw new ApiError(400, 'weeklyPlanId wajib diisi di query');
  await assertWeeklyPlanIdAccess(req, weeklyPlanId);
  const mealPlans = await mealPlanService.getByWeeklyPlanId(weeklyPlanId);
  success(res, 'Meal plans berhasil diambil', { mealPlans });
}));

router.post('/meal-plans', trainerOnly, asyncHandler(async (req, res) => {
  const { weeklyPlanId, day, targetCalories } = req.body;
  if (!weeklyPlanId || !day || !targetCalories) {
    throw new ApiError(400, 'weeklyPlanId, day, dan targetCalories wajib diisi');
  }
  await assertWeeklyPlanIdAccess(req, weeklyPlanId);
  const mealPlan = await mealPlanService.create(req.body);
  success(res, 'Meal plan berhasil dibuat', { mealPlan }, 201);
}));

router.get('/meal-plans/:id', asyncHandler(async (req, res) => {
  const mealPlan = await assertMealPlanIdAccess(req, req.params.id);
  const detailed = await mealPlanService.getById(req.params.id);
  success(res, 'Meal plan berhasil diambil', { mealPlan: detailed || mealPlan });
}));

router.put('/meal-plans/:id/items', trainerOnly, asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items)) throw new ApiError(400, 'items harus berupa array');
  await assertMealPlanIdAccess(req, req.params.id);
  const mealPlan = await mealPlanService.updateItems(req.params.id, items);
  success(res, 'Meal items berhasil diperbarui', { mealPlan });
}));

router.delete('/meal-plans/:id', trainerOnly, asyncHandler(async (req, res) => {
  await assertMealPlanIdAccess(req, req.params.id);
  await mealPlanService.delete(req.params.id);
  success(res, 'Meal plan berhasil dihapus');
}));

// ============================================================
// MEAL ITEMS
// ============================================================

router.get('/meal-items', asyncHandler(async (req, res) => {
  const { mealPlanId } = req.query;
  if (!mealPlanId) throw new ApiError(400, 'mealPlanId wajib diisi di query');
  await assertMealPlanIdAccess(req, mealPlanId);
  const mealItems = await mealItemRepository.findByMealPlanId(mealPlanId);
  success(res, 'Meal items berhasil diambil', { mealItems });
}));

router.get('/meal-items/:id', asyncHandler(async (req, res) => {
  const mealItem = await mealItemRepository.findById(req.params.id);
  if (!mealItem) throw new ApiError(404, 'Meal item tidak ditemukan');
  await assertMealPlanIdAccess(req, mealItem.meal_plan_id);
  success(res, 'Meal item berhasil diambil', { mealItem });
}));

router.post('/meal-items', trainerOnly, asyncHandler(async (req, res) => {
  const { mealPlanId, mealCategory, foodName } = req.body;
  if (!mealPlanId || !mealCategory || !foodName) {
    throw new ApiError(400, 'mealPlanId, mealCategory, dan foodName wajib diisi');
  }
  await assertMealPlanIdAccess(req, mealPlanId);
  const mealItem = await mealItemRepository.create(req.body);
  success(res, 'Meal item berhasil dibuat', { mealItem }, 201);
}));

router.delete('/meal-items/:id', trainerOnly, asyncHandler(async (req, res) => {
  const mealItem = await mealItemRepository.findById(req.params.id);
  if (!mealItem) throw new ApiError(404, 'Meal item tidak ditemukan');
  await assertMealPlanIdAccess(req, mealItem.meal_plan_id);
  await mealItemRepository.delete(req.params.id);
  success(res, 'Meal item berhasil dihapus');
}));

// ============================================================
// DAILY LOGS
// ============================================================

router.get('/daily-logs', asyncHandler(async (req, res) => {
  const { clientId, date, startDate, endDate, days } = req.query;
  if (!clientId) throw new ApiError(400, 'clientId wajib diisi di query');
  await assertClientAccess(req, clientId);

  if (date) {
    const dailyLog = await dailyLogService.getByClientAndDate(clientId, date);
    return success(res, 'Daily log berhasil diambil', { dailyLog });
  }

  const logs = startDate && endDate
    ? await dailyLogService.getByClientId(clientId, startDate, endDate)
    : await dailyLogService.getRecentByClientId(clientId, Number(days) || 7);
  success(res, 'Daily logs berhasil diambil', { dailyLogs: logs });
}));

router.post('/daily-logs', asyncHandler(async (req, res) => {
  const { clientId, logDate } = req.body;
  if (!clientId || !logDate) throw new ApiError(400, 'clientId dan logDate wajib diisi');
  await assertClientAccess(req, clientId);
  const dailyLog = await dailyLogService.upsert(clientId, req.body);
  success(res, 'Daily log berhasil disimpan', { dailyLog }, 201);
}));

router.post('/daily-logs/workout', asyncHandler(async (req, res) => {
  const { dailyLogId, workoutItemId, isCompleted } = req.body;
  if (!dailyLogId || !workoutItemId || isCompleted === undefined) {
    throw new ApiError(400, 'dailyLogId, workoutItemId, dan isCompleted wajib diisi');
  }
  await assertDailyLogIdAccess(req, dailyLogId);
  const log = await dailyLogService.logWorkout(dailyLogId, workoutItemId, isCompleted);
  success(res, 'Workout log berhasil dicatat', { log }, 201);
}));

router.post('/daily-logs/meal', asyncHandler(async (req, res) => {
  const { dailyLogId, mealItemId, isCompleted } = req.body;
  if (!dailyLogId || !mealItemId || isCompleted === undefined) {
    throw new ApiError(400, 'dailyLogId, mealItemId, dan isCompleted wajib diisi');
  }
  await assertDailyLogIdAccess(req, dailyLogId);
  const log = await dailyLogService.logMeal(dailyLogId, mealItemId, isCompleted);
  success(res, 'Meal log berhasil dicatat', { log }, 201);
}));

router.get('/daily-logs/:id/workout-progress', asyncHandler(async (req, res) => {
  await assertDailyLogIdAccess(req, req.params.id);
  const progress = await dailyLogService.getWorkoutProgress(req.params.id);
  success(res, 'Progress workout berhasil diambil', { progress });
}));

router.get('/daily-logs/:id/meal-progress', asyncHandler(async (req, res) => {
  await assertDailyLogIdAccess(req, req.params.id);
  const progress = await dailyLogService.getMealProgress(req.params.id);
  success(res, 'Progress meal berhasil diambil', { progress });
}));

// ============================================================
// CLIENT STATS
// ============================================================

router.get('/clients/:clientId/stats', asyncHandler(async (req, res) => {
  const { clientId } = req.params;
  await assertClientAccess(req, clientId);
  const stats = await dailyLogService.getClientStats(clientId, Number(req.query.days) || 30);
  success(res, 'Stats klien berhasil diambil', { stats });
}));

// ============================================================
// TODAY AGGREGATE
// ============================================================

router.get('/today', asyncHandler(async (req, res) => {
  let { clientId, date } = req.query;

  if (!clientId) {
    if (req.user.role === 'CLIENT') {
      clientId = req.user.id;
    } else {
      throw new ApiError(400, 'clientId wajib diisi di query');
    }
  }

  await assertClientAccess(req, clientId);

  if (!date) {
    date = new Date().toISOString().slice(0, 10);
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ApiError(400, 'Format date harus YYYY-MM-DD');
  }

  const todayData = await dailyLogService.getToday(clientId, date);
  success(res, 'Data today berhasil diambil', todayData);
}));

// ============================================================
// CUSTOM MEALS
// ============================================================

router.get('/custom-meals', asyncHandler(async (req, res) => {
  let { clientId, date, dailyLogId } = req.query;

  if (dailyLogId) {
    await assertDailyLogIdAccess(req, dailyLogId);
    const meals = await customMealRepository.findByDailyLogId(dailyLogId);
    return success(res, 'Daftar custom meals berhasil diambil', { customMeals: meals });
  }

  if (!clientId) {
    if (req.user.role === 'CLIENT') {
      clientId = req.user.id;
    } else {
      throw new ApiError(400, 'clientId atau dailyLogId wajib diisi');
    }
  }

  await assertClientAccess(req, clientId);
  const targetDate = date || new Date().toISOString().slice(0, 10);
  const meals = await customMealRepository.findByClientAndDate(clientId, targetDate);
  success(res, 'Daftar custom meals berhasil diambil', { customMeals: meals });
}));

router.post('/custom-meals', asyncHandler(async (req, res) => {
  let { clientId, date, dailyLogId, mealCategory, foodName, portionDescription, calories, protein, carbs, fats } = req.body;

  if (!mealCategory || !foodName) {
    throw new ApiError(400, 'mealCategory dan foodName wajib diisi');
  }

  if (!clientId) {
    if (req.user.role === 'CLIENT') {
      clientId = req.user.id;
    } else {
      throw new ApiError(400, 'clientId wajib diisi');
    }
  }

  await assertClientAccess(req, clientId);

  if (!dailyLogId) {
    const targetDate = date || new Date().toISOString().slice(0, 10);
    let dailyLog = await dailyLogRepository.findByClientAndDate(clientId, targetDate);
    if (!dailyLog) {
      dailyLog = await dailyLogRepository.create({ clientId, logDate: targetDate, stepCount: 0 });
    }
    dailyLogId = dailyLog.id;
  } else {
    await assertDailyLogIdAccess(req, dailyLogId);
  }

  const customMeal = await customMealRepository.create({
    clientId,
    dailyLogId,
    mealCategory,
    foodName,
    portionDescription,
    calories,
    protein,
    carbs,
    fats,
  });

  success(res, 'Custom meal berhasil dicatat', { customMeal }, 201);
}));

router.delete('/custom-meals/:id', asyncHandler(async (req, res) => {
  const meal = await customMealRepository.findById(req.params.id);
  if (!meal) throw new ApiError(404, 'Custom meal tidak ditemukan');
  await assertClientAccess(req, meal.client_id);
  await customMealRepository.delete(req.params.id);
  success(res, 'Custom meal berhasil dihapus');
}));

module.exports = router;
