const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class WeeklyPlanRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM weekly_plans WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByClientId(clientId, limit = 10) {
    const [rows] = await pool.execute(
      'SELECT * FROM weekly_plans WHERE client_id = ? ORDER BY week_number DESC LIMIT ?',
      [clientId, limit]
    );
    return rows;
  }

  async findByClientAndDate(clientId, date) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans 
       WHERE client_id = ? AND start_date <= ? AND end_date >= ?
       ORDER BY week_number DESC LIMIT 1`,
      [clientId, date, date]
    );
    if (rows[0]) return rows[0];
    return this.findActiveByClientId(clientId);
  }

  async findActiveByClientId(clientId) {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans WHERE client_id = ? AND status IN ('DRAFT', 'APPROVED') 
       ORDER BY week_number DESC LIMIT 1`,
      [clientId]
    );
    return rows[0] || null;
  }

  async findByTrainerId(trainerId) {
    const [rows] = await pool.execute(
      `SELECT wp.*, u.full_name as client_name
       FROM weekly_plans wp
       JOIN users u ON wp.client_id = u.id
       WHERE wp.trainer_id = ?
       ORDER BY wp.week_number DESC`,
      [trainerId]
    );
    return rows;
  }

  async create({ clientId, trainerId = null, weekNumber, startDate, endDate, status = 'DRAFT', aiRawResponse = null, evalMessage = null }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO weekly_plans (id, client_id, trainer_id, week_number, start_date, end_date, status, ai_raw_response, eval_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, clientId, trainerId, weekNumber, startDate, endDate, status, aiRawResponse ? JSON.stringify(aiRawResponse) : null, evalMessage]
    );
    return this.findById(id);
  }

  async updateStatus(id, status) {
    await pool.execute('UPDATE weekly_plans SET status = ? WHERE id = ?', [status, id]);
    return this.findById(id);
  }

  async update(id, { evalMessage, aiRawResponse, status }) {
    const fields = [];
    const values = [];

    if (evalMessage !== undefined) { fields.push('eval_message = ?'); values.push(evalMessage); }
    if (aiRawResponse !== undefined) { fields.push('ai_raw_response = ?'); values.push(JSON.stringify(aiRawResponse)); }
    if (status !== undefined) { fields.push('status = ?'); values.push(status); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE weekly_plans SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async markAsRead(id) {
    await pool.execute('UPDATE weekly_plans SET is_read_by_client = true WHERE id = ?', [id]);
  }

  async delete(id) {
    await pool.execute('DELETE FROM weekly_plans WHERE id = ?', [id]);
  }
}

module.exports = new WeeklyPlanRepository();
