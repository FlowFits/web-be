const express = require('express');
const router = express.Router();
const { ApiError } = require('../middleware/errorHandler');
const authMiddleware = require('../middleware/authMiddleware');
const { verifyRole } = require('../middleware/roleMiddleware');
const { assertClientAccess } = require('../middleware/accessControl');
const { aiGenerateLimiter } = require('../middleware/rateLimiter');
const weeklyPlanGenerator = require('../services/ai/WeeklyPlanGenerator');
const openAiClient = require('../services/ai/OpenAiClient');
const aiGenerationJobRepository = require('../repositories/AiGenerationJobRepository');
const weeklyPlanService = require('../services/WeeklyPlanService');

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const success = (res, message, data = null, statusCode = 200) =>
  res.status(statusCode).json({ status: 'success', message, data });

const trainerOnly = verifyRole('TRAINER');

router.use(authMiddleware);

// ============================================================
// AI STATUS
// ============================================================

router.get('/status', trainerOnly, (req, res) => {
  success(res, 'Status AI berhasil diambil', {
    provider: 'openai',
    configured: openAiClient.isConfigured(),
    model: openAiClient.model || null,
    baseUrl: openAiClient.baseUrl,
    timeoutMs: openAiClient.timeoutMs,
  });
});

// ============================================================
// AI WEEKLY PLAN GENERATION
// ============================================================

router.post('/weekly-plans/generate', trainerOnly, aiGenerateLimiter, asyncHandler(async (req, res) => {
  const {
    clientId,
    weekStart = null,
    weekNumber = null,
    notes = null,
    publishMode = 'auto',
  } = req.body || {};

  if (!clientId) throw new ApiError(400, 'clientId wajib diisi');
  if (!['auto', 'schedule', 'now'].includes(publishMode)) {
    throw new ApiError(400, 'publishMode harus auto, schedule, atau now');
  }

  await assertClientAccess(req, clientId);

  const result = await weeklyPlanGenerator.generate({
    clientId,
    trainerId: req.user.id,
    requestedBy: req.user.id,
    weekStart,
    weekNumber,
    notes,
    publishMode,
  });

  success(res, 'Weekly plan AI berhasil dibuat', result, 201);
}));

// ============================================================
// AI GENERATION JOBS
// ============================================================

router.get('/jobs', trainerOnly, asyncHandler(async (req, res) => {
  const { clientId } = req.query;
  if (!clientId) throw new ApiError(400, 'clientId wajib diisi di query');
  await assertClientAccess(req, clientId);

  const jobs = await aiGenerationJobRepository.findByClientId(
    clientId,
    Number(req.query.limit) || 20
  );
  success(res, 'AI jobs berhasil diambil', { jobs });
}));

router.get('/jobs/:id', trainerOnly, asyncHandler(async (req, res) => {
  const job = await aiGenerationJobRepository.findById(req.params.id);
  if (!job) throw new ApiError(404, 'AI job tidak ditemukan');
  await assertClientAccess(req, job.client_id);

  let plan = null;
  if (job.weekly_plan_id) {
    plan = await weeklyPlanService.getById(job.weekly_plan_id);
  }

  success(res, 'AI job berhasil diambil', { job, plan });
}));

module.exports = router;
