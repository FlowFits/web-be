const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class AiGenerationJobRepository {
  async create({ clientId, requestedBy, weekNumber, weekStart, status = 'QUEUED' }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO ai_generation_jobs
        (id, client_id, requested_by, week_number, week_start, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, clientId, requestedBy, weekNumber, weekStart, status]
    );
    return this.findById(id);
  }

  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM ai_generation_jobs WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByClientId(clientId, limit = 20) {
    const [rows] = await pool.execute(
      `SELECT * FROM ai_generation_jobs
        WHERE client_id = ?
        ORDER BY created_at DESC LIMIT ?`,
      [clientId, limit]
    );
    return rows;
  }

  async update(id, { status, weeklyPlanId, errorMessage, aiMeta }) {
    const fields = [];
    const values = [];

    if (status !== undefined) { fields.push('status = ?'); values.push(status); }
    if (weeklyPlanId !== undefined) { fields.push('weekly_plan_id = ?'); values.push(weeklyPlanId); }
    if (errorMessage !== undefined) { fields.push('error_message = ?'); values.push(errorMessage); }
    if (aiMeta !== undefined) { fields.push('ai_meta = ?'); values.push(JSON.stringify(aiMeta)); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE ai_generation_jobs SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async markGenerating(id) {
    await pool.execute(
      `UPDATE ai_generation_jobs SET status = 'GENERATING', error_message = NULL WHERE id = ?`,
      [id]
    );
  }

  async findLatestByClientAndWeekStart(clientId, weekStart) {
    const [rows] = await pool.execute(
      `SELECT * FROM ai_generation_jobs
        WHERE client_id = ? AND week_start = ?
        ORDER BY created_at DESC LIMIT 1`,
      [clientId, weekStart]
    );
    return rows[0] || null;
  }

  async findByStatus(status, limit = 20) {
    const [rows] = await pool.execute(
      `SELECT * FROM ai_generation_jobs
        WHERE status = ?
        ORDER BY created_at ASC LIMIT ?`,
      [status, limit]
    );
    return rows;
  }
}

module.exports = new AiGenerationJobRepository();
