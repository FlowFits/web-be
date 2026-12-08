const openAiClient = require('./ai/OpenAiClient');
const weeklyReportRepository = require('../repositories/WeeklyReportRepository');
const weeklyReportService = require('./WeeklyReportService');
const { WEEKLY_EVALUATION_SCHEMA } = require('./ai/WeeklyEvaluationSchema');

const FAILED_RETRY_COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_EVALUATION_LENGTH = 900;

function parseReportJson(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value) || {};
  } catch {
    return {};
  }
}

class WeeklyEvaluationService {
  buildSystemPrompt() {
    return `Kamu adalah coach kebugaran yang ramah untuk aplikasi FlowFits.

TUGAS
Tulis evaluasi mingguan untuk client berdasarkan data laporan yang diberikan.

ATURAN
1. Gunakan hanya angka dan fakta dari data. Jangan mengarang angka.
2. Tulis 2-4 kalimat dalam bahasa Indonesia sederhana dan hangat.
3. Sebutkan satu hal yang sudah bagus dan satu fokus realistis minggu depan.
4. Jangan menghakimi, jangan memberi diagnosis medis, dan jangan memakai istilah teknis.
5. Jangan menyebut dirimu AI. Tulis seperti coach yang memberi catatan.
6. Maksimal 600 karakter.
7. Jika ada hari yang asupan kalorinya melebihi target harian, sebutkan dengan lembut sebagai bahan perhatian coach, tanpa menghakimi.
8. Jika ada makan yang diganti dengan custom meal, sebutkan singkat sebagai konteks, bukan sebagai kesalahan.

Kembalikan JSON sesuai schema.`;
  }

  buildUserPrompt(report) {
    const data = {
      weekNumber: report.weekNumber,
      periodStart: report.periodStart,
      periodEnd: report.periodEnd,
      workout: {
        completed: report.workoutCompleted,
        total: report.workoutTotal,
        percentage: report.workoutPercentage,
      },
      meal: {
        completed: report.mealCompleted,
        total: report.mealTotal,
        percentage: report.mealPercentage,
      },
      steps: {
        total: report.stepTotal,
        target: report.stepTargetTotal,
        percentage: report.stepPercentage,
      },
      weightDelta: report.weightDelta,
      complianceScore: report.complianceScore,
      mealIntake: report.mealIntake,
      mealSubstitutions: report.mealSubstitutions,
      deterministicSummary: report.summaryText,
    };

    return `Buat evaluasi mingguan dari data berikut:\n\n${JSON.stringify(data, null, 2)}\n\nIngat: jangan mengarang angka dan jangan memberi diagnosis medis.`;
  }

  async callAi(report) {
    let lastError = null;

    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await openAiClient.generateStructuredJson({
          schemaName: 'flowfits_weekly_evaluation',
          systemPrompt: this.buildSystemPrompt(),
          userPrompt: this.buildUserPrompt(report),
          schema: WEEKLY_EVALUATION_SCHEMA,
          promptVersion: 'weekly-evaluation.v1',
          maxOutputTokens: 500,
          temperature: 0.4,
        });
      } catch (error) {
        lastError = error;
        const retryable = [502, 503, 504].includes(error.statusCode);
        if (!retryable || attempt === 2) break;
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    }

    throw lastError;
  }

  parseReportJson(value) {
    return parseReportJson(value);
  }

  isAiConfigured() {
    return openAiClient.isConfigured();
  }

  isPending(row) {
    if (!row || Boolean(row.is_provisional)) return false;
    const reportJson = parseReportJson(row.report_json);
    if (reportJson.aiEvaluation) return false;
    if (reportJson.aiEvaluationStatus === 'FAILED') {
      const attemptedAt = Date.parse(reportJson.aiEvaluationAttemptedAt || '');
      if (Number.isFinite(attemptedAt) && Date.now() - attemptedAt < FAILED_RETRY_COOLDOWN_MS) {
        return false;
      }
    }
    return true;
  }

  /**
   * Generate evaluasi AI untuk satu weekly report final.
   * Return string evaluasi, atau null kalau report provisional / gagal.
   */
  async generateForReport(reportOrId) {
    const id = typeof reportOrId === 'string' ? reportOrId : reportOrId?.id;
    if (!id) return null;

    const raw = await weeklyReportRepository.findById(id);
    if (!raw) return null;
    if (Boolean(raw.is_provisional)) return null;

    const reportJson = parseReportJson(raw.report_json);
    if (reportJson.aiEvaluation) {
      return reportJson.aiEvaluation;
    }

    if (reportJson.aiEvaluationStatus === 'FAILED') {
      const attemptedAt = Date.parse(reportJson.aiEvaluationAttemptedAt || '');
      if (Number.isFinite(attemptedAt) && Date.now() - attemptedAt < FAILED_RETRY_COOLDOWN_MS) {
        return null;
      }
    }

    const formatted = weeklyReportService.format(raw);
    if (!formatted) return null;

    try {
      const { data, meta } = await this.callAi(formatted);
      const evaluation = String(data?.evaluation || '').trim().slice(0, MAX_EVALUATION_LENGTH);
      if (!evaluation) {
        throw new Error('AI tidak mengembalikan teks evaluasi');
      }

      await weeklyReportRepository.update(raw.id, {
        reportJson: {
          ...reportJson,
          aiEvaluation: evaluation,
          aiEvaluationGeneratedAt: new Date().toISOString(),
          aiEvaluationStatus: 'READY',
          aiEvaluationMeta: meta,
          aiEvaluationError: null,
        },
      });

      return evaluation;
    } catch (error) {
      await weeklyReportRepository
        .update(raw.id, {
          reportJson: {
            ...reportJson,
            aiEvaluationStatus: 'FAILED',
            aiEvaluationError: String(error.message || error).slice(0, 500),
            aiEvaluationAttemptedAt: new Date().toISOString(),
          },
        })
        .catch(() => {});

      console.error(
        `[WEEKLY EVALUATION] Gagal membuat evaluasi report ${raw.id}:`,
        error.message
      );
      return null;
    }
  }
}

module.exports = new WeeklyEvaluationService();
