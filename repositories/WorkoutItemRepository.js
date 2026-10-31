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

  async findByWorkoutPlanId(workoutPlanId) {
    const [rows] = await pool.execute(
      'SELECT * FROM workout_items WHERE workout_plan_id = ? ORDER BY order_index',
      [workoutPlanId]
    );
    return rows;
  }

  async create({ workoutPlanId, exerciseName, sets, reps, recommendedWeight = null, notes = null, orderIndex = 0 }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO workout_items (id, workout_plan_id, exercise_name, sets, reps, recommended_weight, notes, order_index)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, workoutPlanId, exerciseName, sets, reps, recommendedWeight, notes, orderIndex]
    );
    return this.findById(id);
  }

  async bulkCreate(items) {
    const results = [];
    for (const item of items) {
      const created = await this.create(item);
      results.push(created);
    }
    return results;
  }

  async delete(id) {
    await pool.execute('DELETE FROM workout_items WHERE id = ?', [id]);
  }

  async deleteByWorkoutPlanId(workoutPlanId) {
    await pool.execute('DELETE FROM workout_items WHERE workout_plan_id = ?', [workoutPlanId]);
  }
}

module.exports = new WorkoutItemRepository();
