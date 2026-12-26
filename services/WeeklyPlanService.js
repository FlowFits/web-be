const weeklyPlanRepository = require('../repositories/WeeklyPlanRepository');
const weeklyPlanVersionRepository = require('../repositories/WeeklyPlanVersionRepository');
const workoutPlanRepository = require('../repositories/WorkoutPlanRepository');
const workoutItemRepository = require('../repositories/WorkoutItemRepository');
const mealPlanRepository = require('../repositories/MealPlanRepository');
const mealItemRepository = require('../repositories/MealItemRepository');
const workoutPlanService = require('./WorkoutPlanService');
const mealPlanService = require('./MealPlanService');
const dailyStepTargetService = require('./DailyStepTargetService');
const clientPreferenceRepository = require('../repositories/ClientPreferenceRepository');
const { withTransaction } = require('../src/config/database');
const { ApiError } = require('../middleware/errorHandler');
const { addDays, isPast } = require('../src/utils/time');
const { normalizeWorkoutDays } = require('../src/utils/workoutSchedule');

const PLAN_DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

class WeeklyPlanService {
  async getById(id) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    return this.enrich(plan);
  }

  async getByClientId(clientId, limit = 10, { publishedOnly = false } = {}) {
    const plans = await weeklyPlanRepository.findByClientId(clientId, limit, { publishedOnly });
    return Promise.all(plans.map((p) => this.enrich(p)));
  }

  async getActiveByClientId(clientId, { publishedOnly = false } = {}) {
    const plan = await weeklyPlanRepository.findActiveByClientId(clientId, { publishedOnly });
    if (!plan) return null;
    return this.enrich(plan);
  }

  async getByTrainerId(trainerId) {
    const plans = await weeklyPlanRepository.findByTrainerId(trainerId);
    return Promise.all(plans.map((p) => this.enrich(p)));
  }

  async listAll({ clientId = null, trainerId = null, limit = 100 } = {}) {
    const plans = await weeklyPlanRepository.findAll({
      clientId: clientId || null,
      trainerId: trainerId || null,
      limit,
    });
    return Promise.all(plans.map((p) => this.enrich(p)));
  }

  async create(data) {
    const { workoutPlans = [], mealPlans = [], ...planData } = data;

    return withTransaction(async () => {
      const plan = await weeklyPlanRepository.create(planData);

      for (const workoutPlan of workoutPlans) {
        await workoutPlanService.create({ ...workoutPlan, weeklyPlanId: plan.id });
      }

      for (const mealPlan of mealPlans) {
        await mealPlanService.create({ ...mealPlan, weeklyPlanId: plan.id });
      }

      // Snapshot versi awal supaya riwayat tetap ada walau belum diedit.
      await this.snapshotVersion(plan, { reason: 'initial' });

      return this.enrich(plan);
    });
  }

  /**
   * Trainer approve. Kalau plan punya jadwal publish di masa depan,
   * approve hanya mengubah status review dan plan tetap menunggu jadwal.
   * Kalau tidak ada jadwal (atau jadwal sudah lewat), publish sekarang.
   */
  async approve(id, trainerId) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    this.assertEditable(plan);

    if (plan.published_at) {
      const updated = await weeklyPlanRepository.update(plan.id, { reviewState: 'TRAINER_APPROVED' });
      return this.enrich(updated);
    }

    const scheduledInFuture = plan.publish_at && !isPast(plan.publish_at);
    if (scheduledInFuture) {
      const updated = await weeklyPlanRepository.update(plan.id, {
        status: 'APPROVED',
        reviewState: 'TRAINER_APPROVED',
      });
      return this.enrich(updated);
    }

    return this.publish(plan.id, {
      publishedBy: trainerId,
      reviewState: 'TRAINER_APPROVED',
    });
  }

  async override(id, trainerId, updates) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    this.assertEditable(plan);

    await this.snapshotVersion(plan, {
      editedBy: trainerId,
      reason: 'trainer_override',
    });

    const nextVersion = Number(plan.current_version || 1) + 1;
    const isPublished = Boolean(plan.published_at);

    await weeklyPlanRepository.setVersion(plan.id, nextVersion, {
      publishedVersion: isPublished ? nextVersion : plan.published_version,
    });

    const allowed = ['evalMessage', 'aiRawResponse', 'aiMeta'];
    if (!isPublished) {
      allowed.push('weekNumber', 'startDate', 'endDate');
    }
    const safeUpdates = {};
    for (const key of allowed) {
      if (updates[key] !== undefined) safeUpdates[key] = updates[key];
    }

    const updated = await weeklyPlanRepository.update(plan.id, {
      ...safeUpdates,
      status: 'OVERRIDDEN',
      reviewState: isPublished ? 'TRAINER_EDITED' : plan.review_state,
    });

    // Snapshot state baru (versi setelah edit) supaya riwayat lengkap.
    await this.snapshotVersion(updated, {
      editedBy: trainerId,
      reason: 'trainer_override_result',
    });

    return this.enrich(updated);
  }

  async publish(id, { publishedBy = null, reviewState = 'AI_PUBLISHED_PENDING_EDIT' } = {}) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

    await this.snapshotVersion(plan, { reason: 'publish' });

    const published = await weeklyPlanRepository.publish(id, {
      publishedBy,
      reviewState,
    });

    await dailyStepTargetService.ensureWeekTargets(published.client_id, published);

    return this.enrich(published);
  }

  async schedule(id, { publishAt, editLockedAt = null, reviewDeadlineAt = null }) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

    const scheduled = await weeklyPlanRepository.schedulePublish(id, {
      publishAt,
      editLockedAt,
      reviewDeadlineAt,
    });
    return this.enrich(scheduled);
  }

  async lockEditing(id) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    const locked = await weeklyPlanRepository.lockEditing(id);
    return this.enrich(locked);
  }

  assertEditable(plan) {
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

    if (plan.review_state === 'LOCKED') {
      throw new ApiError(409, 'Plan sudah dikunci dan tidak bisa diedit lagi');
    }

    if (plan.edit_locked_at && isPast(plan.edit_locked_at)) {
      throw new ApiError(409, 'Batas waktu edit trainer sudah lewat');
    }
  }

  /**
   * Cegah trainer mengubah hari yang sudah berjalan dan sudah punya log user.
   * Hari future tetap bisa diedit.
   */
  async assertDayEditable(plan, day) {
    this.assertEditable(plan);

    const targetIndex = PLAN_DAYS.indexOf(String(day || '').toUpperCase());
    if (targetIndex < 0) return;

    const startStr = typeof plan.start_date === 'string'
      ? plan.start_date.slice(0, 10)
      : `${plan.start_date.getFullYear()}-${String(plan.start_date.getMonth() + 1).padStart(2, '0')}-${String(plan.start_date.getDate()).padStart(2, '0')}`;
    const [sy, sm, sd] = startStr.split('-').map(Number);
    const startJsDay = new Date(sy, sm - 1, sd).getDay(); // 0=Sun..6=Sat
    const startIndex = (startJsDay + 6) % 7; // 0=Mon..6=Sun
    const offset = (targetIndex - startIndex + 7) % 7;

    const targetDate = addDays(startStr, offset);
    const today = new Date();
    const todayString = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    if (targetDate < todayString) {
      throw new ApiError(409, `Hari ${day} sudah lewat dan tidak bisa diubah`);
    }

    // Hari yang sudah punya log user tidak boleh diubah, termasuk hari ini
    // atau hari future yang sudah dicatat lebih awal.
    const workoutPlan = await workoutPlanRepository.findByWeeklyPlanIdAndDay(plan.id, day);
    if (workoutPlan && await workoutItemRepository.hasUserLogs(workoutPlan.id)) {
      throw new ApiError(409, `Hari ${day} sudah memiliki aktivitas user dan tidak bisa diubah`);
    }
    const mealPlan = await mealPlanRepository.findByWeeklyPlanIdAndDay(plan.id, day);
    if (mealPlan && await mealItemRepository.hasUserLogs(mealPlan.id)) {
      throw new ApiError(409, `Hari ${day} sudah memiliki aktivitas user dan tidak bisa diubah`);
    }
  }

  /**
   * Cegah trainer menambah/mengubah workout di hari rest sesuai jadwal klien.
   * Jadwal null = data lama, tidak diblokir.
   */
  async assertWorkoutDayAllowed(plan, day) {
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    const normalizedDay = String(day || '').toUpperCase();
    if (!PLAN_DAYS.includes(normalizedDay)) return;

    const preferences = await clientPreferenceRepository.findByUserId(plan.client_id);
    const workoutDays = normalizeWorkoutDays(preferences?.workout_days);
    if (workoutDays.length === 0) return;

    if (!workoutDays.includes(normalizedDay)) {
      throw new ApiError(
        409,
        `Hari ${normalizedDay} adalah rest day sesuai jadwal klien dan tidak bisa ditambah workout`
      );
    }
  }

  /**
   * Dipanggil sebelum trainer mengubah isi plan.
   * Menyimpan snapshot versi lama dan menaikkan current_version.
   */
  async beginRevision(planId, { editedBy = null, reason = 'trainer_edit' } = {}) {
    const plan = await weeklyPlanRepository.findById(planId);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    this.assertEditable(plan);

    await this.snapshotVersion(plan, { editedBy, reason });

    const nextVersion = Number(plan.current_version || 1) + 1;
    const isPublished = Boolean(plan.published_at);
    const updated = await weeklyPlanRepository.setVersion(plan.id, nextVersion, {
      publishedVersion: isPublished ? nextVersion : plan.published_version,
    });

    if (isPublished) {
      return weeklyPlanRepository.update(plan.id, { reviewState: 'TRAINER_EDITED' });
    }

    return updated;
  }

  async snapshotVersion(plan, { editedBy = null, reason = null } = {}) {
    const version = Number(plan.current_version || 1);
    if (await weeklyPlanVersionRepository.exists(plan.id, version)) {
      return null;
    }

    const snapshot = await this.enrich(plan);
    return weeklyPlanVersionRepository.create({
      weeklyPlanId: plan.id,
      version,
      snapshot,
      editedBy,
      editReason: reason,
    });
  }

  async getVersions(planId) {
    const rows = await weeklyPlanVersionRepository.findByWeeklyPlanId(planId);
    return rows.map((row) => {
      let snapshot = row.snapshot;
      if (typeof snapshot === 'string') {
        try { snapshot = JSON.parse(snapshot); } catch { snapshot = null; }
      }
      return {
        id: row.id,
        weeklyPlanId: row.weekly_plan_id,
        version: Number(row.version),
        snapshot,
        editedBy: row.edited_by,
        editReason: row.edit_reason,
        createdAt: row.created_at,
      };
    });
  }

  async addEvaluation(id, evalMessage) {
    const plan = await weeklyPlanRepository.findById(id);
    if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');
    this.assertEditable(plan);
    return weeklyPlanRepository.update(id, { evalMessage });
  }

  async delete(id) {
    return withTransaction(async () => {
      const plan = await weeklyPlanRepository.findById(id);
      if (!plan) throw new ApiError(404, 'Weekly plan tidak ditemukan');

      if (plan.published_at) {
        throw new ApiError(409, 'Plan yang sudah dipublish tidak boleh dihapus. Gunakan versi/revisi.');
      }

      const workoutPlans = await workoutPlanRepository.findByWeeklyPlanId(id);
      for (const wp of workoutPlans) {
        await workoutItemRepository.deleteByWorkoutPlanId(wp.id);
      }
      await workoutPlanRepository.deleteByWeeklyPlanId(id);

      const mealPlans = await mealPlanRepository.findByWeeklyPlanId(id);
      for (const mp of mealPlans) {
        await mealItemRepository.deleteByMealPlanId(mp.id);
      }
      await mealPlanRepository.deleteByWeeklyPlanId(id);

      await weeklyPlanRepository.delete(id);
    });
  }

  async enrich(plan) {
    const [workoutPlans, mealPlans, preferences] = await Promise.all([
      workoutPlanRepository.findByWeeklyPlanId(plan.id),
      mealPlanRepository.findByWeeklyPlanId(plan.id),
      clientPreferenceRepository.findByUserId(plan.client_id),
    ]);

    const [enrichedWorkouts, enrichedMeals] = await Promise.all([
      Promise.all(
        workoutPlans.map(async (wp) => ({
          ...wp,
          items: await workoutItemRepository.findByWorkoutPlanId(wp.id),
        }))
      ),
      Promise.all(
        mealPlans.map(async (mp) => ({
          ...mp,
          items: await mealItemRepository.findByMealPlanId(mp.id),
        }))
      ),
    ]);

    let aiMeta = plan.ai_meta;
    if (typeof aiMeta === 'string') {
      try { aiMeta = JSON.parse(aiMeta); } catch { aiMeta = null; }
    }

    let aiRawResponse = plan.ai_raw_response;
    if (typeof aiRawResponse === 'string') {
      try { aiRawResponse = JSON.parse(aiRawResponse); } catch { aiRawResponse = null; }
    }

    const editLocked = plan.review_state === 'LOCKED'
      || (plan.edit_locked_at ? isPast(plan.edit_locked_at) : false);

    const workoutDays = normalizeWorkoutDays(preferences?.workout_days);

    return {
      ...plan,
      ai_meta: aiMeta,
      ai_raw_response: aiRawResponse,
      isPublished: Boolean(plan.published_at),
      isEditLocked: editLocked,
      canEdit: !editLocked,
      workoutDays: workoutDays.length > 0 ? workoutDays : null,
      workoutFrequency: preferences?.workout_frequency || null,
      workoutPlans: enrichedWorkouts,
      mealPlans: enrichedMeals,
    };
  }
}

module.exports = new WeeklyPlanService();
