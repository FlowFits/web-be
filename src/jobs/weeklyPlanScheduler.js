const weeklyPlanRepository = require('../../repositories/WeeklyPlanRepository');
const weeklyPlanService = require('../../services/WeeklyPlanService');
const weeklyReportService = require('../../services/WeeklyReportService');
const weeklyReportRepository = require('../../repositories/WeeklyReportRepository');
const weeklyEvaluationService = require('../../services/WeeklyEvaluationService');
const weeklyPlanGenerator = require('../../services/ai/WeeklyPlanGenerator');
const { dateString, addDays } = require('../utils/time');

/**
 * Scheduler harian untuk alur AI weekly plan.
 *
 * Jadwal yang diasumsikan (waktu lokal server):
 *   Senin 00:05  finalisasi laporan minggu lalu
 *   Senin 00:10  generate plan minggu berjalan (opsional, butuh OPENAI_MODEL)
 *   Senin 06:00  publish plan yang sudah dijadwalkan
 *   Senin 23:59  kunci edit trainer
 *
 * Fungsi publish/lock berjalan setiap tick sehingga tetap benar walau server
 * sempat mati saat jadwalnya lewat (catch-up).
 */

const state = {
  lastFinalizeDate: null,
  running: false,
};

function nowString() {
  return dateString();
}

async function publishDuePlans() {
  const due = await weeklyPlanRepository.findDueForPublish();
  const results = [];

  for (const plan of due) {
    try {
      const reviewState = plan.review_state === 'TRAINER_APPROVED'
        ? 'TRAINER_APPROVED'
        : 'AI_PUBLISHED_PENDING_EDIT';
      await weeklyPlanService.publish(plan.id, {
        publishedBy: plan.published_by || null,
        reviewState,
      });
      results.push({ planId: plan.id, action: 'published' });
    } catch (err) {
      console.error(`[SCHEDULER] Gagal publish plan ${plan.id}:`, err.message);
      results.push({ planId: plan.id, action: 'publish_failed', error: err.message });
    }
  }

  return results;
}

async function lockDuePlans() {
  const due = await weeklyPlanRepository.findDueForLock();
  const results = [];

  for (const plan of due) {
    try {
      await weeklyPlanService.lockEditing(plan.id);
      results.push({ planId: plan.id, action: 'locked' });
    } catch (err) {
      console.error(`[SCHEDULER] Gagal lock plan ${plan.id}:`, err.message);
      results.push({ planId: plan.id, action: 'lock_failed', error: err.message });
    }
  }

  return results;
}

async function finalizeLastWeekReports() {
  const today = nowString();
  const now = new Date();

  // Hanya jalankan sekali per hari, setelah pukul 00:05.
  if (now.getHours() === 0 && now.getMinutes() < 5) return [];
  if (state.lastFinalizeDate === today) return [];

  const results = [];

  // Catch-up 7 hari terakhir: kalau server sempat mati Senin pagi, laporan
  // minggu lalu tetap difinalisasi saat server hidup lagi.
  for (let offset = 1; offset <= 7; offset++) {
    const endDate = addDays(today, -offset);
    const plans = await weeklyPlanRepository.findPlansEndingOn(endDate);

    for (const plan of plans) {
      if (!plan.published_at) continue;
      try {
        const report = await weeklyReportService.generateForPlan(plan, { provisional: false });
        results.push({ planId: plan.id, reportId: report ? report.id : null });
      } catch (err) {
        console.error(`[SCHEDULER] Gagal finalisasi report plan ${plan.id}:`, err.message);
        results.push({ planId: plan.id, error: err.message });
      }
    }
  }

  state.lastFinalizeDate = today;
  return results;
}

async function generateNextWeekPlans() {
  if (String(process.env.AI_AUTO_GENERATE_WEEKLY || 'false').toLowerCase() !== 'true') {
    return [];
  }

  const now = new Date();
  const today = nowString();
  const isMonday = now.getDay() === 1;
  if (!isMonday) return [];

  const minutes = now.getHours() * 60 + now.getMinutes();
  // Jendela 00:10 - 05:00.
  if (minutes < 10 || minutes > 300) return [];

  const results = await weeklyPlanGenerator.generateForEligibleClients({
    weekStart: today,
    limit: Number(process.env.AI_AUTO_GENERATE_LIMIT) || 10,
  });

  return results;
}

async function generatePendingWeeklyEvaluations() {
  if (!weeklyEvaluationService.isAiConfigured()) return [];

  const rows = await weeklyReportRepository.findFinalized(100);
  const pending = rows.filter((row) => weeklyEvaluationService.isPending(row));
  const limit = Math.max(1, Number(process.env.AI_EVALUATION_BATCH_SIZE) || 3);
  const batch = pending.slice(0, limit);
  const results = [];

  for (const row of batch) {
    const evaluation = await weeklyEvaluationService.generateForReport(row);
    results.push({ reportId: row.id, ok: Boolean(evaluation) });
  }

  return results;
}

async function runSchedulerOnce() {
  if (state.running) return { skipped: true };
  state.running = true;

  try {
    const published = await publishDuePlans();
    const locked = await lockDuePlans();
    const reports = await finalizeLastWeekReports();
    const generated = await generateNextWeekPlans();
    const evaluations = await generatePendingWeeklyEvaluations();
    return { published, locked, reports, generated, evaluations };
  } finally {
    state.running = false;
  }
}

function startWeeklyPlanScheduler() {
  if (String(process.env.SCHEDULER_ENABLED || 'true').toLowerCase() === 'false') {
    console.log('[SCHEDULER] Dinonaktifkan lewat SCHEDULER_ENABLED=false');
    return null;
  }

  const intervalMs = Math.max(
    15000,
    Number(process.env.SCHEDULER_INTERVAL_MS) || 60000
  );

  const tick = () => {
    runSchedulerOnce().catch((err) => {
      console.error('[SCHEDULER] Tick gagal:', err.message);
    });
  };

  const timer = setInterval(tick, intervalMs);
  if (typeof timer.unref === 'function') timer.unref();
  tick();

  console.log(`[SCHEDULER] Berjalan setiap ${Math.round(intervalMs / 1000)} detik`);
  return timer;
}

module.exports = {
  startWeeklyPlanScheduler,
  runSchedulerOnce,
  publishDuePlans,
  lockDuePlans,
  finalizeLastWeekReports,
  generatePendingWeeklyEvaluations,
};
