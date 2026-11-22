const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class WorkoutItemRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM workout_items WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findClientIdByItemId(id) {
    const [rows] = await pool.execute(
      `SELECT wpl.client_id
       FROM workout_items wi
       JOIN workout_plans wp ON wi.workout_plan_id = wp.id
       JOIN weekly_plans wpl ON wp.weekly_plan_id = wpl.id
       WHERE wi.id = ?`,
      [id]
    );
    return rows[0] ? rows[0].client_id : null;
  }

  async findPlanInfoByItemId(id) {
    const [rows] = await pool.execute(
      `SELECT wi.id AS item_id,
              wpl.id AS weekly_plan_id,
              wpl.client_id,
              wpl.status,
              wpl.published_at
       FROM workout_items wi
       JOIN workout_plans wp ON wi.workout_plan_id = wp.id
       JOIN weekly_plans wpl ON wp.weekly_plan_id = wpl.id
       WHERE wi.id = ?`,
      [id]
    );
    return rows[0] || null;
  }

  async findByWorkoutPlanId(workoutPlanId, { includeArchived = false } = {}) {
    const filter = includeArchived ? '' : 'AND is_active = TRUE';
    const [rows] = await pool.execute(
      `SELECT * FROM workout_items
        WHERE workout_plan_id = ? ${filter}
        ORDER BY order_index, id`,
      [workoutPlanId]
    );
    return rows;
  }

  async create({
    workoutPlanId,
    exerciseId = null,
    exerciseName,
    sets,
    reps,
    restSeconds = null,
    recommendedWeight = null,
    notes = null,
    orderIndex = 0,
    versionAdded = 1,
  }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO workout_items
        (id, workout_plan_id, exercise_id, exercise_name, sets, reps, rest_seconds,
         recommended_weight, notes, order_index, is_active, version_added)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
      [
        id,
        workoutPlanId,
        exerciseId,
        exerciseName,
        sets,
        reps,
        restSeconds,
        recommendedWeight,
        notes,
        orderIndex,
        versionAdded,
      ]
    );
    return this.findById(id);
  }

  async bulkCreate(items) {
    const results = [];
    for (const item of items) {
      results.push(await this.create(item));
    }
    return results;
  }

  async archiveByWorkoutPlanId(workoutPlanId) {
    await pool.execute(
      `UPDATE workout_items
          SET is_active = FALSE, archived_at = NOW()
        WHERE workout_plan_id = ? AND is_active = TRUE`,
      [workoutPlanId]
    );
  }

  async archive(id) {
    await pool.execute(
      `UPDATE workout_items
          SET is_active = FALSE, archived_at = NOW()
        WHERE id = ?`,
      [id]
    );
    return this.findById(id);
  }

  async hasUserLogs(workoutPlanId) {
    const [rows] = await pool.execute(
      `SELECT COUNT(*) AS n
         FROM daily_workout_logs dwl
         JOIN workout_items wi ON dwl.workout_item_id = wi.id
        WHERE wi.workout_plan_id = ?`,
      [workoutPlanId]
    );
    return Number(rows[0].n) > 0;
  }

  async delete(id) {
    await pool.execute('DELETE FROM workout_items WHERE id = ?', [id]);
  }

  async deleteByWorkoutPlanId(workoutPlanId) {
    await pool.execute('DELETE FROM workout_items WHERE workout_plan_id = ?', [workoutPlanId]);
  }
}

module.exports = new WorkoutItemRepository();
