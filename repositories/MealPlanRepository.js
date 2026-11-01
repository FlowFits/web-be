const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class MealPlanRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM meal_plans WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByWeeklyPlanIdAndDay(weeklyPlanId, day) {
    const [rows] = await pool.execute(
      'SELECT * FROM meal_plans WHERE weekly_plan_id = ? AND day = ? LIMIT 1',
      [weeklyPlanId, day]
    );
    return rows[0] || null;
  }

  async findByWeeklyPlanId(weeklyPlanId) {
    const [rows] = await pool.execute(
      'SELECT * FROM meal_plans WHERE weekly_plan_id = ? ORDER BY FIELD(day, "MONDAY","TUESDAY","WEDNESDAY","THURSDAY","FRIDAY","SATURDAY","SUNDAY")',
      [weeklyPlanId]
    );
    return rows;
  }

  async create({ weeklyPlanId, day, targetCalories, targetProtein, targetCarbs, targetFats }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO meal_plans (id, weekly_plan_id, day, target_calories, target_protein, target_carbs, target_fats)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, weeklyPlanId, day, targetCalories, targetProtein, targetCarbs, targetFats]
    );
    return this.findById(id);
  }

  async delete(id) {
    await pool.execute('DELETE FROM meal_plans WHERE id = ?', [id]);
  }

  async deleteByWeeklyPlanId(weeklyPlanId) {
    await pool.execute('DELETE FROM meal_plans WHERE weekly_plan_id = ?', [weeklyPlanId]);
  }
}

module.exports = new MealPlanRepository();
