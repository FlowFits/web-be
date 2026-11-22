const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class WeeklyPlanVersionRepository {
  async create({ weeklyPlanId, version, snapshot, editedBy = null, editReason = null }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO weekly_plan_versions
        (id, weekly_plan_id, version, snapshot, edited_by, edit_reason)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, weeklyPlanId, version, JSON.stringify(snapshot), editedBy, editReason]
    );
    return this.findById(id);
  }

  async findById(id) {
    const [rows] = await pool.execute(
      'SELECT * FROM weekly_plan_versions WHERE id = ?',
      [id]
    );
    return rows[0] || null;
  }

  async findByWeeklyPlanId(weeklyPlanId) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plan_versions
        WHERE weekly_plan_id = ?
        ORDER BY version DESC`,
      [weeklyPlanId]
    );
    return rows;
  }

  async findLatest(weeklyPlanId) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plan_versions
        WHERE weekly_plan_id = ?
        ORDER BY version DESC LIMIT 1`,
      [weeklyPlanId]
    );
    return rows[0] || null;
  }

  async exists(weeklyPlanId, version) {
    const [rows] = await pool.execute(
      `SELECT id FROM weekly_plan_versions
        WHERE weekly_plan_id = ? AND version = ? LIMIT 1`,
      [weeklyPlanId, version]
    );
    return Boolean(rows[0]);
  }
}

module.exports = new WeeklyPlanVersionRepository();
