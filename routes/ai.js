const express = require('express');
const router = express.Router();
const { ApiError } = require('../middleware/errorHandler');
const authMiddleware = require('../middleware/authMiddleware');
const { verifyRole } = require('../middleware/roleMiddleware');
const { assertClientAccess } = require('../middleware/accessControl');
const { aiGenerateLimiter, aiOnboardingLimiter } = require('../middleware/rateLimiter');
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
// AI ONBOARDING — WEEK 1 TANPA TRAINER
// ============================================================

// Lock in-process per client supaya dua device/tab yang membuka onboarding
// bersamaan tidak membuat dua weekly plan. Untuk multi-instance backend,
// ganti dengan DB advisory lock.
const onboardingInFlight = new Map();

router.post('/onboarding/first-plan', aiOnboardingLimiter, asyncHandler(async (req, res) => {
  if (req.user.role !== 'CLIENT') {
    throw new ApiError(403, 'Endpoint ini hanya untuk akun klien');
  }

  const clientId = req.user.id;
  const inFlight = onboardingInFlight.get(clientId);

  if (inFlight) {
    try {
      await inFlight;
    } catch {
      // Request pertama gagal; di bawah kita cek apakah plan tetap ada.
    }

    const existing = await weeklyPlanService.getActiveByClientId(clientId, {
      publishedOnly: false,
    });
    if (existing) {
      return success(res, 'Plan minggu pertama sudah tersedia', {
        plan: existing,
        existing: true,
      });
    }

    throw new ApiError(409, 'Plan pertama sedang dibuat. Coba lagi sebentar lagi.');
  }

  const task = (async () => {
    // Idempotensi: kalau sudah pernah dibuat, jangan generate ulang.
    const existing = await weeklyPlanService.getActiveByClientId(clientId, {
      publishedOnly: false,
    });
    if (existing) {
      return { existing: true, plan: existing };
    }

    const result = await weeklyPlanGenerator.generate({
      clientId,
      trainerId: null,
      requestedBy: clientId,
      startToday: true,
      publishMode: 'now',
    });
    return { existing: false, result };
  })();

  onboardingInFlight.set(clientId, task);

  try {
    const outcome = await task;
    if (outcome.existing) {
      return success(res, 'Plan minggu pertama sudah tersedia', {
        plan: outcome.plan,
        existing: true,
      });
    }
    return success(res, 'Plan AI minggu pertama berhasil dibuat', outcome.result, 201);
  } finally {
    onboardingInFlight.delete(clientId);
  }
}));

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
