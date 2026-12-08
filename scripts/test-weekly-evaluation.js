require('dotenv').config();

const { v4: uuidv4 } = require('uuid');
const db = require('../src/config/database');
const openAiClient = require('../services/ai/OpenAiClient');
const weeklyEvaluationService = require('../services/WeeklyEvaluationService');
const weeklyReportRepository = require('../repositories/WeeklyReportRepository');
const weeklyReportService = require('../services/WeeklyReportService');
const { ApiError } = require('../middleware/errorHandler');

let passed = 0;
let failed = 0;
const insertedIds = [];

function assert(cond, name, details = '') {
  if (cond) {
    console.log(`  [PASS] ${name}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${name}${details ? ` (${details})` : ''}`);
    failed++;
  }
}

async function getClientId() {
  const [rows] = await db.query(
    "SELECT id FROM users WHERE email = 'bima@flowfits.test' LIMIT 1"
  );
  if (!rows.length) throw new Error('Seed client bima tidak ditemukan');
  return rows[0].id;
}

async function insertReport(clientId, { provisional = false, weekNumber = 99, periodStart = '2026-01-05', reportJson = { dailySteps: [] } }) {
  const id = uuidv4();
  insertedIds.push(id);
  await db.execute(
    `INSERT INTO weekly_reports
      (id, weekly_plan_id, client_id, week_number, period_start, period_end,
       workout_total, workout_completed, workout_percentage,
       meal_total, meal_completed, meal_percentage,
       weight_start, weight_end, weight_delta,
       step_total, step_target_total, step_percentage, step_is_scored,
       compliance_score, score_weights, score_version, is_fully_compliant,
       is_provisional, report_json)
     VALUES (?, NULL, ?, ?, ?, ?,
             5, 4, 80,
             10, 7, 70,
             70, 69.6, -0.4,
             50000, 60000, 83.33, FALSE,
             76, ?, 'v1', FALSE,
             ?, ?)`,
    [
      id,
      clientId,
      weekNumber,
      periodStart,
      periodStart,
      JSON.stringify({ workoutWeight: 0.6, mealWeight: 0.4 }),
      provisional,
      JSON.stringify(reportJson),
    ]
  );
  return id;
}

async function run() {
  const originalStructured = openAiClient.generateStructuredJson;
  let callCount = 0;

  try {
    const clientId = await getClientId();

    console.log('=== Deterministic summary ===');
    const reportId = await insertReport(clientId, { weekNumber: 91, periodStart: '2026-01-05' });
    const report = await weeklyReportRepository.findById(reportId);
    const formatted = weeklyReportService.format(report);
    assert(formatted.summaryText.includes('80%'), `summary workout 80% (${formatted.summaryText})`);
    assert(formatted.summaryText.includes('70%'), 'summary meal 70%');
    assert(formatted.summaryText.includes('Langkah'), 'summary menyertakan langkah');
    assert(formatted.summaryText.includes('turun 0,4 kg'), 'summary menyertakan berat');

    console.log('\n=== Caution asupan melebihi target harian ===');
    const intakeSummary = weeklyReportService.summarizeMealIntake([
      { date: '2026-01-05', targetCalories: 2000, consumedCalories: 1800 },
      { date: '2026-01-06', targetCalories: 2000, consumedCalories: 2300 },
      { date: '2026-01-07', targetCalories: 0, consumedCalories: 900 },
    ]);
    assert(intakeSummary.daysOverTarget === 1, 'Hanya hari yang melebihi target dihitung');
    assert(intakeSummary.totalExcessCalories === 300, 'Total kelebihan kalori dihitung');
    assert(intakeSummary.days[0]?.date === '2026-01-06', 'Tanggal hari berlebih tersimpan');

    const intakeReportId = await insertReport(clientId, {
      weekNumber: 90,
      periodStart: '2026-01-05',
      reportJson: { dailySteps: [], mealIntake: intakeSummary },
    });
    const intakeReport = weeklyReportService.format(
      await weeklyReportRepository.findById(intakeReportId)
    );
    assert(
      intakeReport.summaryText.includes('melebihi target harian'),
      `Summary memuat caution asupan (${intakeReport.summaryText})`
    );
    const intakePrompt = weeklyEvaluationService.buildUserPrompt(intakeReport);
    assert(intakePrompt.includes('"daysOverTarget": 1'), 'Prompt AI memuat jumlah hari berlebih');
    assert(intakePrompt.includes('"totalExcessCalories": 300'), 'Prompt AI memuat total kelebihan');

    console.log('\n=== AI evaluation untuk report final ===');
    openAiClient.generateStructuredJson = async () => {
      callCount++;
      return {
        data: { evaluation: 'Minggu ini kamu konsisten. Fokus minggu depan adalah makan malam.' },
        meta: { provider: 'openai', model: 'mock', promptVersion: 'weekly-evaluation.v1' },
      };
    };

    const evaluation = await weeklyEvaluationService.generateForReport(reportId);
    assert(
      evaluation === 'Minggu ini kamu konsisten. Fokus minggu depan adalah makan malam.',
      'Evaluasi AI dibuat',
      String(evaluation)
    );
    assert(callCount === 1, 'AI dipanggil sekali', String(callCount));

    const stored = await weeklyReportRepository.findById(reportId);
    const storedJson = typeof stored.report_json === 'string'
      ? JSON.parse(stored.report_json)
      : stored.report_json;
    assert(storedJson.aiEvaluation === evaluation, 'aiEvaluation tersimpan di report_json');
    assert(storedJson.aiEvaluationStatus === 'READY', 'status READY');

    const second = await weeklyEvaluationService.generateForReport(reportId);
    assert(second === evaluation, 'Panggilan kedua mengembalikan evaluasi cache');
    assert(callCount === 1, 'Tidak ada AI call tambahan', String(callCount));

    console.log('\n=== Report provisional dilewati ===');
    const provisionalId = await insertReport(clientId, {
      provisional: true,
      weekNumber: 92,
      periodStart: '2026-01-12',
    });
    const provisionalEval = await weeklyEvaluationService.generateForReport(provisionalId);
    assert(provisionalEval === null, 'Provisional tidak dibuatkan AI evaluation');
    assert(callCount === 1, 'AI tetap tidak dipanggil untuk provisional', String(callCount));

    console.log('\n=== Fallback saat AI gagal ===');
    openAiClient.generateStructuredJson = async () => {
      callCount++;
      throw new ApiError(502, 'mock provider gagal');
    };
    const failedId = await insertReport(clientId, {
      weekNumber: 93,
      periodStart: '2026-01-19',
    });
    const failedEval = await weeklyEvaluationService.generateForReport(failedId);
    assert(failedEval === null, 'AI gagal mengembalikan null');
    const failedRow = await weeklyReportRepository.findById(failedId);
    const failedJson = typeof failedRow.report_json === 'string'
      ? JSON.parse(failedRow.report_json)
      : failedRow.report_json;
    assert(failedJson.aiEvaluationStatus === 'FAILED', 'status FAILED tersimpan');
    assert(Boolean(failedJson.aiEvaluationError), 'error tersimpan');

    console.log('\n=== Scheduler mengisi AI evaluation report final ===');
    openAiClient.generateStructuredJson = async () => ({
      data: { evaluation: 'Evaluasi dari scheduler.' },
      meta: { provider: 'openai', model: 'mock', promptVersion: 'weekly-evaluation.v1' },
    });
    const schedulerReportId = await insertReport(clientId, {
      weekNumber: 94,
      periodStart: '2026-01-26',
    });
    const previousBatchSize = process.env.AI_EVALUATION_BATCH_SIZE;
    process.env.AI_EVALUATION_BATCH_SIZE = '1';
    let schedulerResults;
    try {
      schedulerResults = await require('../src/jobs/weeklyPlanScheduler')
        .generatePendingWeeklyEvaluations();
    } finally {
      if (previousBatchSize === undefined) {
        delete process.env.AI_EVALUATION_BATCH_SIZE;
      } else {
        process.env.AI_EVALUATION_BATCH_SIZE = previousBatchSize;
      }
    }
    assert(Array.isArray(schedulerResults), 'generatePendingWeeklyEvaluations mengembalikan array');
    const schedulerRow = await weeklyReportRepository.findById(schedulerReportId);
    const schedulerJson = typeof schedulerRow.report_json === 'string'
      ? JSON.parse(schedulerRow.report_json)
      : schedulerRow.report_json;
    assert(
      schedulerJson.aiEvaluation === 'Evaluasi dari scheduler.',
      'Scheduler menyimpan AI evaluation',
      String(schedulerJson.aiEvaluation)
    );
  } finally {
    openAiClient.generateStructuredJson = originalStructured;
    for (const id of insertedIds) {
      await db.query('DELETE FROM weekly_reports WHERE id = ?', [id]).catch(() => {});
    }
    await db.end().catch(() => {});
  }

  console.log(`\nRESULT: ${passed} PASSED | ${failed} FAILED`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch(async (error) => {
  console.error('TEST ERROR:', error);
  await db.end().catch(() => {});
  process.exit(1);
});
