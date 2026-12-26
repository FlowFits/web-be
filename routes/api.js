const express = require('express');
const router = express.Router();
const { ApiError } = require('../middleware/errorHandler');
const authMiddleware = require('../middleware/authMiddleware');
const { verifyRole } = require('../middleware/roleMiddleware');
const { aiEstimateLimiter } = require('../middleware/rateLimiter');
const {
  assertClientAccess,
  assertSelfOrTrainer,
  assertWeeklyPlanIdAccess,
  assertWorkoutPlanIdAccess,
  assertMealPlanIdAccess,
  assertDailyLogIdAccess,
} = require('../middleware/accessControl');

const userService = require('../services/UserService');
const avatarService = require('../services/AvatarService');
const { singleAvatar } = require('../middleware/upload');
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
const foodService = require('../services/FoodService');
const foodEstimateService = require('../services/FoodEstimateService');
const exerciseService = require('../services/ExerciseService');
const trainerInviteService = require('../services/TrainerInviteService');
const dailyLogRepository = require('../repositories/DailyLogRepository');
const dailyStepTargetService = require('../services/DailyStepTargetService');
const weeklyReportService = require('../services/WeeklyReportService');
const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const { dateString } = require('../src/utils/time');

// Bungkus handler async -> error diteruskan ke error handler via next(error)
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const success = (res, message, data = null, statusCode = 200) =>
  res.status(statusCode).json({ status: 'success', message, data });

const trainerOnly = verifyRole('TRAINER');
const adminOnly = verifyRole('ADMIN');
const adminOrTrainer = verifyRole('ADMIN', 'TRAINER');

const VALID_USER_ROLES = new Set(['ADMIN', 'TRAINER', 'CLIENT']);

// Semua route di bawah ini wajib token. Otorisasi role dipasang per route.
router.use(authMiddleware);

// ============================================================
// USERS
// ============================================================

router.get('/users', adminOnly, asyncHandler(async (req, res) => {
  const { q, role, limit, offset } = req.query;
  const result = await userService.list({ q, role, limit, offset });
  success(res, 'Daftar user berhasil diambil', result);
}));

router.get('/users/:id', asyncHandler(async (req, res) => {
  await assertSelfOrTrainer(req, req.params.id);
  const user = await userService.getById(req.params.id);
  success(res, 'User berhasil diambil', { user });
}));

router.post('/users', adminOnly, asyncHandler(async (req, res) => {
  const { email, password, fullName, role } = req.body;
  if (!email || !password || !fullName) {
    throw new ApiError(400, 'email, password, dan fullName wajib diisi');
  }
  const requestedRole = String(role ?? 'CLIENT').trim().toUpperCase();
  if (!VALID_USER_ROLES.has(requestedRole)) {
    throw new ApiError(400, 'role harus ADMIN, TRAINER, atau CLIENT');
  }
  const existing = await userService.getByEmail(String(email).trim().toLowerCase());
  if (existing) {
    throw new ApiError(409, 'Email sudah terdaftar');
  }
  const result = await authService.register({
    email,
    password,
    fullName,
    role: requestedRole,
    allowAdmin: true,
    ...(requestedRole === 'TRAINER' && process.env.TRAINER_ACCESS_CODE
      ? { trainerCode: process.env.TRAINER_ACCESS_CODE }
      : {}),
  });
  success(res, 'User berhasil dibuat', result, 201);
}));

router.put('/users/:id', asyncHandler(async (req, res) => {
  await assertClientAccess(req, req.params.id);

  if (req.user.role === 'ADMIN') {
    const { fullName, email, role, password, avatarUrl, fcmToken } = req.body || {};
    const hasAnyField = [fullName, email, role, password, avatarUrl, fcmToken]
      .some((value) => value !== undefined);
    if (!hasAnyField) {
      throw new ApiError(400, 'Minimal satu field harus diisi');
    }
    const user = await userService.adminUpdate(req.params.id, {
      fullName,
      email,
      role,
      password,
      avatarUrl,
      fcmToken,
    });
    return success(res, 'User berhasil diperbarui', { user });
  }

  const { fullName, avatarUrl, fcmToken, email, role, password } = req.body || {};
  if (email !== undefined || role !== undefined || password !== undefined) {
    throw new ApiError(403, 'Hanya admin yang dapat mengubah email, role, atau password');
  }
  if (!fullName && !avatarUrl && !fcmToken) {
    throw new ApiError(400, 'Minimal satu field (fullName, avatarUrl, fcmToken) harus diisi');
  }
  const user = await userService.update(req.params.id, { fullName, avatarUrl, fcmToken });
  return success(res, 'User berhasil diperbarui', { user });
}));

router.delete('/users/:id', adminOnly, asyncHandler(async (req, res) => {
  if (req.params.id === req.user.id) {
    throw new ApiError(400, 'Tidak dapat menghapus akun sendiri');
  }
  await assertClientAccess(req, req.params.id);
  await userService.delete(req.params.id, req.user.id);
  success(res, 'User berhasil dihapus');
}));

// Upload avatar (multipart/form-data, field "avatar"). Disimpan ke Cloudinary.
router.post(
  '/users/:id/avatar',
  asyncHandler(async (req, res, next) => {
    await assertSelfOrTrainer(req, req.params.id);
    next();
  }),
  singleAvatar,
  asyncHandler(async (req, res) => {
    const user = await avatarService.updateAvatar(req.params.id, req.file);
    success(res, 'Avatar berhasil diperbarui', { user });
  })
);

router.delete('/users/:id/avatar', asyncHandler(async (req, res) => {
  await assertSelfOrTrainer(req, req.params.id);
  const user = await avatarService.removeAvatar(req.params.id);
  success(res, 'Avatar berhasil dihapus', { user });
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
  const preferences = await clientPreferenceService.upsert(userId, data, {
    role: req.user.role,
  });
  success(res, 'Preferensi klien berhasil disimpan', { preferences });
}));

// ============================================================
// WEEKLY PLANS
// ============================================================

router.get('/weekly-plans', asyncHandler(async (req, res) => {
  const { clientId, trainerId, limit } = req.query;

  if (req.user.role === 'CLIENT') {
    if (clientId && clientId !== req.user.id) {
      throw new ApiError(403, 'Anda hanya boleh melihat plan milik sendiri');
    }
    const weeklyPlans = await weeklyPlanService.getByClientId(
      req.user.id,
      Number(limit) || 10,
      { publishedOnly: true }
    );
    return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
  }

  if (req.user.role === 'ADMIN') {
    const weeklyPlans = await weeklyPlanService.listAll({
      clientId: clientId || null,
      trainerId: trainerId || null,
      limit: Number(limit) || 100,
    });
    return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
  }

  if (trainerId && trainerId !== req.user.id) {
    throw new ApiError(403, 'Anda hanya boleh melihat plan milik sendiri');
  }

  if (clientId) {
    await assertClientAccess(req, clientId);
    const weeklyPlans = await weeklyPlanService.getByClientId(
      clientId,
      Number(limit) || 10
    );
    return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
  }

  const weeklyPlans = await weeklyPlanService.getByTrainerId(req.user.id);
  return success(res, 'Weekly plans berhasil diambil', { weeklyPlans });
}));

router.post('/weekly-plans', adminOrTrainer, asyncHandler(async (req, res) => {
  const { clientId, weekNumber, startDate, endDate } = req.body;
  if (!clientId || !weekNumber || !startDate || !endDate) {
    throw new ApiError(400, 'clientId, weekNumber, startDate, dan endDate wajib diisi');
  }
  await assertClientAccess(req, clientId);
  const trainerId = req.user.role === 'ADMIN'
    ? (req.body.trainerId ? String(req.body.trainerId).trim() : null)
    : req.user.id;
  const weeklyPlan = await weeklyPlanService.create({
    ...req.body,
    clientId,
    trainerId,
  });
  success(res, 'Weekly plan berhasil dibuat', { weeklyPlan }, 201);
}));

router.get('/weekly-plans/:id', asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.getById(req.params.id);
  success(res, 'Weekly plan berhasil diambil', { weeklyPlan });
}));

router.put('/weekly-plans/:id/override', adminOrTrainer, asyncHandler(async (req, res) => {
  const { trainerId, ...updates } = req.body;
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.override(req.params.id, req.user.id, updates);
  success(res, 'Weekly plan berhasil di-override', { weeklyPlan });
}));

router.patch('/weekly-plans/:id/approve', adminOrTrainer, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.approve(req.params.id, req.user.id);
  success(res, 'Weekly plan berhasil di-approve', { weeklyPlan });
}));

router.delete('/weekly-plans/:id', adminOrTrainer, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  await weeklyPlanService.delete(req.params.id);
  success(res, 'Weekly plan berhasil dihapus');
}));

router.post('/weekly-plans/:id/publish', adminOrTrainer, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.publish(req.params.id, {
    publishedBy: req.user.id,
    reviewState: 'TRAINER_APPROVED',
  });
  success(res, 'Weekly plan berhasil dipublish', { weeklyPlan });
}));

router.post('/weekly-plans/:id/lock', adminOrTrainer, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const weeklyPlan = await weeklyPlanService.lockEditing(req.params.id);
  success(res, 'Weekly plan berhasil dikunci', { weeklyPlan });
}));

router.get('/weekly-plans/:id/versions', adminOrTrainer, asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const versions = await weeklyPlanService.getVersions(req.params.id);
  success(res, 'Versi weekly plan berhasil diambil', { versions });
}));

router.get('/weekly-plans/:id/reports', asyncHandler(async (req, res) => {
  await assertWeeklyPlanIdAccess(req, req.params.id);
  const reports = await weeklyReportService.getByPlanId(req.params.id);
  success(res, 'Laporan weekly plan berhasil diambil', { reports });
}));

// ============================================================
// WEEKLY REPORTS
// ============================================================

router.get('/weekly-reports', asyncHandler(async (req, res) => {
  const { clientId, limit } = req.query;

  if (!clientId) {
    if (req.user.role !== 'ADMIN') {
      throw new ApiError(400, 'clientId wajib diisi di query');
    }
    const reports = await weeklyReportService.getAll({
      limit: Number(limit) || 50,
    });
    return success(res, 'Weekly reports berhasil diambil', { reports });
  }

  await assertClientAccess(req, clientId);

  if (req.user.role === 'ADMIN') {
    const reports = await weeklyReportService.getAll({
      clientId,
      limit: Number(limit) || 50,
    });
    return success(res, 'Weekly reports berhasil diambil', { reports });
  }

  const reports = await weeklyReportService.getByClientId(
    clientId,
    Number(limit) || 12
  );
  success(res, 'Weekly reports berhasil diambil', { reports });
}));

router.post('/weekly-reports/generate', adminOrTrainer, asyncHandler(async (req, res) => {
  const { weeklyPlanId, force } = req.body || {};
  if (!weeklyPlanId) throw new ApiError(400, 'weeklyPlanId wajib diisi');
  await assertWeeklyPlanIdAccess(req, weeklyPlanId);
  const plan = await weeklyPlanRepository.findById(weeklyPlanId);
  if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
  if (!plan.published_at) {
    throw new ApiError(409, 'Laporan hanya bisa dibuat setelah plan dipublish');
  }
  const report = await weeklyReportService.generateForPlan(plan, {
    force: Boolean(force),
  });
  success(res, 'Weekly report berhasil dibuat', { report }, 201);
}));

router.get('/weekly-reports/:id', asyncHandler(async (req, res) => {
  const report = await weeklyReportService.getById(req.params.id);
  await assertClientAccess(req, report.clientId);
  success(res, 'Weekly report berhasil diambil', { report });
}));

router.patch('/weekly-reports/:id', adminOrTrainer, asyncHandler(async (req, res) => {
  const existing = await weeklyReportService.getById(req.params.id);
  await assertClientAccess(req, existing.clientId);
  const report = await weeklyReportService.updateById(req.params.id, req.body || {});
  success(res, 'Weekly report berhasil diperbarui', { report });
}));

router.delete('/weekly-reports/:id', adminOrTrainer, asyncHandler(async (req, res) => {
  const existing = await weeklyReportService.getById(req.params.id);
  await assertClientAccess(req, existing.clientId);
  await weeklyReportService.delete(req.params.id);
  success(res, 'Weekly report berhasil dihapus');
}));

// ============================================================
// DAILY STEP TARGETS
// ============================================================

router.get('/daily-step-targets', asyncHandler(async (req, res) => {
  const { clientId, startDate, endDate } = req.query;
  if (!clientId) throw new ApiError(400, 'clientId wajib diisi di query');
  await assertClientAccess(req, clientId);

  if (startDate && endDate) {
    const stepTargets = await dailyStepTargetService.list(clientId, startDate, endDate);
    return success(res, 'Target langkah berhasil diambil', { stepTargets });
  }

  const today = dateString();
  const stepTarget = await dailyStepTargetService.getOrCreate(clientId, today);
  return success(res, 'Target langkah berhasil diambil', { stepTarget });
}));

router.put('/daily-step-targets', trainerOnly, asyncHandler(async (req, res) => {
  const { clientId, targetDate, targetSteps, reason } = req.body;
  if (!clientId || !targetDate || targetSteps === undefined) {
    throw new ApiError(400, 'clientId, targetDate, dan targetSteps wajib diisi');
  }
  await assertClientAccess(req, clientId);
  const stepTarget = await dailyStepTargetService.override(
    clientId,
    targetDate,
    targetSteps,
    req.user.id,
    reason
  );
  success(res, 'Target langkah berhasil di-override', { stepTarget });
}));

// ============================================================
// TRAINER CLIENTS
// ============================================================

router.get('/trainer/clients', trainerOnly, asyncHandler(async (req, res) => {
  const clients = await trainerClientService.getTrainerClients(req.user.id);
  success(res, 'Daftar klien trainer berhasil diambil', { clients });
}));

router.post('/trainer/clients', trainerOnly, asyncHandler(async (req, res) => {
  throw new ApiError(
    403,
    'Penambahan klien harus melalui undangan atau kode coach dengan persetujuan kedua pihak'
  );
}));

router.delete('/trainer/clients/:clientId', trainerOnly, asyncHandler(async (req, res) => {
  await trainerClientService.removeClient(req.user.id, req.params.clientId);
  success(res, 'Klien berhasil dihapus dari trainer');
}));

router.post('/trainer/invites', trainerOnly, asyncHandler(async (req, res) => {
  const { clientEmail } = req.body;
  if (!clientEmail) throw new ApiError(400, 'clientEmail wajib diisi');
  const result = await trainerInviteService.createInvite(req.user.id, clientEmail);
  success(res, 'Undangan berhasil dibuat dan menunggu persetujuan klien', result, 201);
}));

router.get('/trainer/invites', trainerOnly, asyncHandler(async (req, res) => {
  const { invites, trainerCode } = await trainerInviteService.getTrainerInvites(req.user.id);
  success(res, 'Daftar undangan berhasil diambil', { invites, trainerCode });
}));

router.post('/trainer/invites/:inviteId/approve', trainerOnly, asyncHandler(async (req, res) => {
  const result = await trainerInviteService.approveClientRequest(req.params.inviteId, req.user.id);
  success(res, result.message, result);
}));

router.post('/trainer/invites/:inviteId/reject', trainerOnly, asyncHandler(async (req, res) => {
  const result = await trainerInviteService.rejectClientRequest(req.params.inviteId, req.user.id);
  success(res, result.message, result);
}));

router.get('/invites/pending', asyncHandler(async (req, res) => {
  const invites = await trainerInviteService.getPendingForClient(req.user.id);
  success(res, 'Daftar undangan masuk berhasil diambil', { invites });
}));

router.post('/invites/accept', asyncHandler(async (req, res) => {
  const { inviteCode } = req.body;
  if (!inviteCode) throw new ApiError(400, 'inviteCode wajib diisi');
  const result = await trainerInviteService.acceptInvite(inviteCode, req.user.id);
  success(res, result.message, result);
}));

router.post('/invites/:inviteId/reject', asyncHandler(async (req, res) => {
  const result = await trainerInviteService.rejectInviteByClient(req.params.inviteId, req.user.id);
  success(res, result.message, result);
}));

router.post('/invites/request-trainer', asyncHandler(async (req, res) => {
  const { trainerCode } = req.body;
  if (!trainerCode) throw new ApiError(400, 'trainerCode wajib diisi');
  const result = await trainerInviteService.requestTrainerByCode(trainerCode, req.user.id);
  success(res, result.message, result, 201);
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

router.post('/workout-plans', adminOrTrainer, asyncHandler(async (req, res) => {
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

router.put('/workout-plans/:id/items', adminOrTrainer, asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items)) throw new ApiError(400, 'items harus berupa array');
  await assertWorkoutPlanIdAccess(req, req.params.id);
  const workoutPlan = await workoutPlanService.updateItems(req.params.id, items, {
    editedBy: req.user.id,
  });
  success(res, 'Workout items berhasil diperbarui', { workoutPlan });
}));

router.delete('/workout-plans/:id', adminOrTrainer, asyncHandler(async (req, res) => {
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

router.post('/workout-items', adminOrTrainer, asyncHandler(async (req, res) => {
  const { workoutPlanId, exerciseName, sets, reps } = req.body;
  if (!workoutPlanId || !exerciseName || !sets || !reps) {
    throw new ApiError(400, 'workoutPlanId, exerciseName, sets, dan reps wajib diisi');
  }
  const workoutPlan = await assertWorkoutPlanIdAccess(req, workoutPlanId);
  const weeklyPlan = await weeklyPlanRepository.findById(workoutPlan.weekly_plan_id);
  await weeklyPlanService.assertDayEditable(weeklyPlan, workoutPlan.day);
  await weeklyPlanService.assertWorkoutDayAllowed(weeklyPlan, workoutPlan.day);
  const revised = await weeklyPlanService.beginRevision(weeklyPlan.id, {
    editedBy: req.user.id,
    reason: 'add_workout_item',
  });
  const workoutItem = await workoutItemRepository.create({
    ...req.body,
    versionAdded: Number(revised.current_version || 1),
  });
  await weeklyPlanService.snapshotVersion(revised, {
    editedBy: req.user.id,
    reason: 'add_workout_item_result',
  });
  success(res, 'Workout item berhasil dibuat', { workoutItem }, 201);
}));

router.delete('/workout-items/:id', adminOrTrainer, asyncHandler(async (req, res) => {
  const workoutItem = await workoutItemRepository.findById(req.params.id);
  if (!workoutItem) throw new ApiError(404, 'Workout item tidak ditemukan');
  const workoutPlan = await assertWorkoutPlanIdAccess(req, workoutItem.workout_plan_id);
  const weeklyPlan = await weeklyPlanRepository.findById(workoutPlan.weekly_plan_id);
  await weeklyPlanService.assertDayEditable(weeklyPlan, workoutPlan.day);
  await weeklyPlanService.beginRevision(weeklyPlan.id, {
    editedBy: req.user.id,
    reason: 'remove_workout_item',
  });
  // Soft archive supaya riwayat completion user tidak terhapus.
  await workoutItemRepository.archive(req.params.id);
  const refreshed = await weeklyPlanRepository.findById(weeklyPlan.id);
  await weeklyPlanService.snapshotVersion(refreshed, {
    editedBy: req.user.id,
    reason: 'remove_workout_item_result',
  });
  success(res, 'Workout item berhasil dinonaktifkan');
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

router.post('/meal-plans', adminOrTrainer, asyncHandler(async (req, res) => {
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

router.put('/meal-plans/:id/items', adminOrTrainer, asyncHandler(async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items)) throw new ApiError(400, 'items harus berupa array');
  await assertMealPlanIdAccess(req, req.params.id);
  const mealPlan = await mealPlanService.updateItems(req.params.id, items, {
    editedBy: req.user.id,
  });
  success(res, 'Meal items berhasil diperbarui', { mealPlan });
}));

router.delete('/meal-plans/:id', adminOrTrainer, asyncHandler(async (req, res) => {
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

router.post('/meal-items', adminOrTrainer, asyncHandler(async (req, res) => {
  const { mealPlanId, mealCategory, foodName } = req.body;
  if (!mealPlanId || !mealCategory || !foodName) {
    throw new ApiError(400, 'mealPlanId, mealCategory, dan foodName wajib diisi');
  }
  const mealPlan = await assertMealPlanIdAccess(req, mealPlanId);
  const weeklyPlan = await weeklyPlanRepository.findById(mealPlan.weekly_plan_id);
  await weeklyPlanService.assertDayEditable(weeklyPlan, mealPlan.day);
  const revised = await weeklyPlanService.beginRevision(weeklyPlan.id, {
    editedBy: req.user.id,
    reason: 'add_meal_item',
  });
  const mealItem = await mealItemRepository.create({
    ...req.body,
    versionAdded: Number(revised.current_version || 1),
  });
  await weeklyPlanService.snapshotVersion(revised, {
    editedBy: req.user.id,
    reason: 'add_meal_item_result',
  });
  success(res, 'Meal item berhasil dibuat', { mealItem }, 201);
}));

router.delete('/meal-items/:id', adminOrTrainer, asyncHandler(async (req, res) => {
  const mealItem = await mealItemRepository.findById(req.params.id);
  if (!mealItem) throw new ApiError(404, 'Meal item tidak ditemukan');
  const mealPlan = await assertMealPlanIdAccess(req, mealItem.meal_plan_id);
  const weeklyPlan = await weeklyPlanRepository.findById(mealPlan.weekly_plan_id);
  await weeklyPlanService.assertDayEditable(weeklyPlan, mealPlan.day);
  await weeklyPlanService.beginRevision(weeklyPlan.id, {
    editedBy: req.user.id,
    reason: 'remove_meal_item',
  });
  // Soft archive supaya riwayat completion user tidak terhapus.
  await mealItemRepository.archive(req.params.id);
  const refreshed = await weeklyPlanRepository.findById(weeklyPlan.id);
  await weeklyPlanService.snapshotVersion(refreshed, {
    editedBy: req.user.id,
    reason: 'remove_meal_item_result',
  });
  success(res, 'Meal item berhasil dinonaktifkan');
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
  const log = await dailyLogService.logWorkout(dailyLogId, workoutItemId, isCompleted, {
    requirePublished: req.user.role === 'CLIENT',
  });
  success(res, 'Workout log berhasil dicatat', { log }, 201);
}));

router.post('/daily-logs/meal', asyncHandler(async (req, res) => {
  const { dailyLogId, mealItemId, isCompleted } = req.body;
  if (!dailyLogId || !mealItemId || isCompleted === undefined) {
    throw new ApiError(400, 'dailyLogId, mealItemId, dan isCompleted wajib diisi');
  }
  await assertDailyLogIdAccess(req, dailyLogId);
  const log = await dailyLogService.logMeal(dailyLogId, mealItemId, isCompleted, {
    requirePublished: req.user.role === 'CLIENT',
  });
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

function todayLocalDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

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
    date = dateString();
  } else if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new ApiError(400, 'Format date harus YYYY-MM-DD');
  }

  const todayData = await dailyLogService.getToday(clientId, date);
  success(res, 'Data today berhasil diambil', todayData);
}));

// ============================================================
// FOODS CATALOG (pencarian makanan + preset porsi rumah tangga)
// ============================================================

router.get('/foods', asyncHandler(async (req, res) => {
  const { q = '', menuType, limit = 20, offset = 0, grams } = req.query;
  const result = await foodService.search({ q, menuType, limit, offset, grams });
  success(res, 'Daftar makanan berhasil diambil', result);
}));

router.post('/foods', adminOnly, asyncHandler(async (req, res) => {
  const food = await foodService.create(req.body || {});
  success(res, 'Makanan berhasil ditambahkan', { food }, 201);
}));

router.get('/foods/:foodId', asyncHandler(async (req, res) => {
  const { grams } = req.query;
  const food = await foodService.getById(req.params.foodId, grams);
  success(res, 'Detail makanan berhasil diambil', { food });
}));

router.put('/foods/:foodId', adminOnly, asyncHandler(async (req, res) => {
  const food = await foodService.update(req.params.foodId, req.body || {});
  success(res, 'Makanan berhasil diperbarui', { food });
}));

router.delete('/foods/:foodId', adminOnly, asyncHandler(async (req, res) => {
  await foodService.delete(req.params.foodId);
  success(res, 'Makanan berhasil dihapus');
}));

router.post('/foods/estimate', aiEstimateLimiter, asyncHandler(async (req, res) => {
  const { query, portionSize = null, categoryHint = null, skipCache = false } = req.body || {};
  if (!query || !String(query).trim()) {
    throw new ApiError(400, 'query nama makanan wajib diisi');
  }
  const estimate = await foodEstimateService.estimate({
    query,
    portionSize,
    categoryHint,
    skipCache: skipCache === true,
    clientId: req.user.id,
  });
  success(res, 'Estimasi nutrisi makanan berhasil dibuat', { estimate });
}));

// ============================================================
// EXERCISES CATALOG (workout library)
// ============================================================

router.get('/exercises', asyncHandler(async (req, res) => {
  const { q = '', bodyPart, equipment, level, exerciseType, limit = 30, offset = 0 } = req.query;
  const result = await exerciseService.search({
    q,
    bodyPart,
    equipment,
    level,
    exerciseType,
    limit,
    offset,
  });
  success(res, 'Daftar exercise berhasil diambil', result);
}));

router.post('/exercises', adminOnly, asyncHandler(async (req, res) => {
  const exercise = await exerciseService.create(req.body || {});
  success(res, 'Exercise berhasil ditambahkan', { exercise }, 201);
}));

router.get('/exercises/:exerciseId', asyncHandler(async (req, res) => {
  const exercise = await exerciseService.getById(req.params.exerciseId);
  success(res, 'Detail exercise berhasil diambil', { exercise });
}));

router.put('/exercises/:exerciseId', adminOnly, asyncHandler(async (req, res) => {
  const exercise = await exerciseService.update(req.params.exerciseId, req.body || {});
  success(res, 'Exercise berhasil diperbarui', { exercise });
}));

router.delete('/exercises/:exerciseId', adminOnly, asyncHandler(async (req, res) => {
  await exerciseService.delete(req.params.exerciseId);
  success(res, 'Exercise berhasil dihapus');
}));

// ============================================================
// CUSTOM MEALS
// ============================================================

const CUSTOM_MEAL_SOURCES = new Set([
  'manual',
  'catalog',
  'shared_cache',
  'ai',
  'heuristic',
  'user_history',
]);

router.get('/custom-meals/recent', asyncHandler(async (req, res) => {
  let { clientId, limit = 20 } = req.query;
  if (!clientId) {
    if (req.user.role === 'CLIENT') {
      clientId = req.user.id;
    } else {
      throw new ApiError(400, 'clientId wajib diisi');
    }
  }
  await assertClientAccess(req, clientId);
  const recentMeals = await customMealRepository.findRecentUniqueByClient(clientId, limit);
  success(res, 'Riwayat custom meals terbaru berhasil diambil', { recentMeals });
}));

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
  const targetDate = date || dateString();
  const meals = await customMealRepository.findByClientAndDate(clientId, targetDate);
  success(res, 'Daftar custom meals berhasil diambil', { customMeals: meals });
}));

router.post('/custom-meals', asyncHandler(async (req, res) => {
  let {
    clientId,
    date,
    dailyLogId,
    mealCategory,
    foodId,
    portionKey,
    grams,
    servings,
    source,
    estimateCacheId,
    isSubstitute,
    foodName,
    portionDescription,
    portionG,
    calories,
    protein,
    carbs,
    fats,
  } = req.body;

  if (!mealCategory) {
    throw new ApiError(400, 'mealCategory wajib diisi');
  }

  // Mode katalog: user pilih makanan dari /foods + preset porsi rumah tangga
  // (atau grams/servings) tanpa perlu menghitung kalori/makro manual.
  if (foodId) {
    const resolved = await foodService.resolveCustomMealFromCatalog({
      foodId,
      portionKey,
      grams,
      servings,
    });
    foodName = foodName || resolved.foodName;
    portionDescription = portionDescription || resolved.portionDescription;
    portionG = portionG ?? resolved.grams;
    calories = calories ?? resolved.calories;
    protein = protein ?? resolved.protein;
    carbs = carbs ?? resolved.carbs;
    fats = fats ?? resolved.fats;
  }

  if (!foodName) {
    throw new ApiError(400, 'foodName atau foodId wajib diisi');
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
    const targetDate = date || dateString();
    let dailyLog = await dailyLogRepository.findByClientAndDate(clientId, targetDate);
    if (!dailyLog) {
      dailyLog = await dailyLogRepository.create({ clientId, logDate: targetDate, stepCount: 0 });
    }
    dailyLogId = dailyLog.id;
  } else {
    const dailyLog = await assertDailyLogIdAccess(req, dailyLogId);
    if (dailyLog.client_id !== clientId) {
      throw new ApiError(400, 'dailyLogId tidak sesuai dengan clientId');
    }
  }

  const resolvedSource = CUSTOM_MEAL_SOURCES.has(source)
    ? source
    : (foodId ? 'catalog' : 'manual');
  // Snack selalu aditif; penggantian hanya untuk makan utama.
  const resolvedSubstitute = isSubstitute === true && mealCategory !== 'SNACK';

  const customMeal = await customMealRepository.create({
    clientId,
    dailyLogId,
    mealCategory,
    source: resolvedSource,
    foodId: foodId || null,
    estimateCacheId: estimateCacheId || null,
    isSubstitute: resolvedSubstitute,
    foodName,
    portionDescription,
    portionG,
    calories,
    protein,
    carbs,
    fats,
  });

  success(res, 'Custom meal berhasil dicatat', { customMeal }, 201);
}));

router.patch('/custom-meals/:id', asyncHandler(async (req, res) => {
  const meal = await customMealRepository.findById(req.params.id);
  if (!meal) throw new ApiError(404, 'Custom meal tidak ditemukan');
  await assertClientAccess(req, meal.client_id);

  const { isSubstitute } = req.body || {};
  if (typeof isSubstitute !== 'boolean') {
    throw new ApiError(400, 'isSubstitute wajib berupa boolean');
  }
  if (isSubstitute && meal.meal_category === 'SNACK') {
    throw new ApiError(400, 'Snack tidak bisa menggantikan menu plan');
  }

  const updated = await customMealRepository.setSubstitute(meal.id, isSubstitute);
  success(
    res,
    isSubstitute
      ? 'Custom meal menggantikan menu plan'
      : 'Penggantian menu dibatalkan',
    { customMeal: updated }
  );
}));

router.delete('/custom-meals/:id', asyncHandler(async (req, res) => {
  const meal = await customMealRepository.findById(req.params.id);
  if (!meal) throw new ApiError(404, 'Custom meal tidak ditemukan');
  await assertClientAccess(req, meal.client_id);
  await customMealRepository.delete(req.params.id);
  success(res, 'Custom meal berhasil dihapus');
}));

module.exports = router;
