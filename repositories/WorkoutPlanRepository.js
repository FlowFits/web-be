const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class WorkoutPlanRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM workout_plans WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByWeeklyPlanIdAndDay(weeklyPlanId, day) {
    const [rows] = await pool.execute(
      'SELECT * FROM workout_plans WHERE weekly_plan_id = ? AND day = ? LIMIT 1',
      [weeklyPlanId, day]
    );
    return rows[0] || null;
  }

  async findByWeeklyPlanId(weeklyPlanId) {
    const [rows] = await pool.execute(
      'SELECT * FROM workout_plans WHERE weekly_plan_id = ? ORDER BY FIELD(day, "MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY","SUNDAY")',
      [weeklyPlanId]
    );
    return rows;
  }

  async create({ weeklyPlanId, day, title }) {
    const id = uuidv4();
    await pool.execute(
      'INSERT INTO workout_plans (id, weekly_plan_id, day, title) VALUES (?, ?, ?, ?)',
      [id, weeklyPlanId, day, title]
    );
    return this.findById(id);
  }

  async delete(id) {
    await pool.execute('DELETE FROM workout_plans WHERE id = ?', [id]);
  }

  async deleteByWeeklyPlanId(weeklyPlanId) {
    await pool.execute('DELETE FROM workout_plans WHERE weekly_plan_id = ?', [weeklyPlanId]);
  }
}

module.exports = new WorkoutPlanRepository();
