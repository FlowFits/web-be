const pool = require('../../src/config/database');
const { v4: uuidv4 } = require('uuid');

class DailyWorkoutLogRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM daily_workout_logs WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByDailyLogId(dailyLogId) {
    const [rows] = await pool.execute(
      `SELECT dwl.*, wi.exercise_name, wi.sets, wi.reps, wi.recommended_weight
       FROM daily_workout_logs dwl
       JOIN workout_items wi ON dwl.workout_item_id = wi.id
       WHERE dwl.daily_log_id = ?`,
      [dailyLogId]
    );
    return rows;
  }

  async findByDailyLogIds(dailyLogIds) {
    if (dailyLogIds.length === 0) return [];
    const placeholders = dailyLogIds.map(() => '?').join(',');
    const [rows] = await pool.execute(
      `SELECT dwl.*, wi.exercise_name, wi.sets, wi.reps
       FROM daily_workout_logs dwl
       JOIN workout_items wi ON dwl.workout_item_id = wi.id
       WHERE dwl.daily_log_id IN (${placeholders})`,
      dailyLogIds
    );
    return rows;
  }

  async upsert({ dailyLogId, workoutItemId, isCompleted = false }) {
    const [existing] = await pool.execute(
      'SELECT * FROM daily_workout_logs WHERE daily_log_id = ? AND workout_item_id = ?',
      [dailyLogId, workoutItemId]
    );

    if (existing[0]) {
      await pool.execute(
        'UPDATE daily_workout_logs SET is_completed = ?, completed_at = ? WHERE id = ?',
        [isCompleted, isCompleted ? new Date() : null, existing[0].id]
      );
      return this.findById(existing[0].id);
    }

    const id = uuidv4();
    await pool.execute(
      'INSERT INTO daily_workout_logs (id, daily_log_id, workout_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)',
      [id, dailyLogId, workoutItemId, isCompleted, isCompleted ? new Date() : null]
    );
    return this.findById(id);
  }

  async getCompletionRate(dailyLogId) {
    const [rows] = await pool.execute(
      `SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN is_completed = true THEN 1 ELSE 0 END) as completed
       FROM daily_workout_logs WHERE daily_log_id = ?`,
      [dailyLogId]
    );
    const { total, completed } = rows[0];
    return total > 0 ? Math.round((completed / total) * 100) : 0;
  }

  async delete(id) {
    await pool.execute('DELETE FROM daily_workout_logs WHERE id = ?', [id]);
  }
}

module.exports = new DailyWorkoutLogRepository();
