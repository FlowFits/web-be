const pool = require('../../src/config/database');
const { v4: uuidv4 } = require('uuid');

class DailyLogRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM daily_logs WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByClientAndDate(clientId, logDate) {
    const [rows] = await pool.execute(
      'SELECT * FROM daily_logs WHERE client_id = ? AND log_date = ?',
      [clientId, logDate]
    );
    return rows[0] || null;
  }

  async findByClientId(clientId, startDate = null, endDate = null) {
    let query = 'SELECT * FROM daily_logs WHERE client_id = ?';
    const params = [clientId];

    if (startDate) { query += ' AND log_date >= ?'; params.push(startDate); }
    if (endDate) { query += ' AND log_date <= ?'; params.push(endDate); }

    query += ' ORDER BY log_date DESC';
    const [rows] = await pool.execute(query, params);
    return rows;
  }

  async findRecentByClientId(clientId, days = 7) {
    const [rows] = await pool.execute(
      `SELECT * FROM daily_logs 
       WHERE client_id = ? AND log_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       ORDER BY log_date DESC`,
      [clientId, days]
    );
    return rows;
  }

  async create({ clientId, logDate, loggedWeight = null, stepCount = 0, notes = null }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO daily_logs (id, client_id, log_date, logged_weight, step_count, notes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, clientId, logDate, loggedWeight, stepCount, notes]
    );
    return this.findById(id);
  }

  async upsert({ clientId, logDate, loggedWeight, stepCount, notes }) {
    const existing = await this.findByClientAndDate(clientId, logDate);
    if (existing) {
      return this.update(existing.id, { loggedWeight, stepCount, notes });
    }
    return this.create({ clientId, logDate, loggedWeight, stepCount, notes });
  }

  async update(id, { loggedWeight, stepCount, notes }) {
    const fields = [];
    const values = [];

    if (loggedWeight !== undefined) { fields.push('logged_weight = ?'); values.push(loggedWeight); }
    if (stepCount !== undefined) { fields.push('step_count = ?'); values.push(stepCount); }
    if (notes !== undefined) { fields.push('notes = ?'); values.push(notes); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE daily_logs SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async getWeightHistory(clientId, days = 30) {
    const [rows] = await pool.execute(
      `SELECT log_date, logged_weight FROM daily_logs 
       WHERE client_id = ? AND logged_weight IS NOT NULL AND log_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       ORDER BY log_date ASC`,
      [clientId, days]
    );
    return rows;
  }

  async getStepHistory(clientId, days = 30) {
    const [rows] = await pool.execute(
      `SELECT log_date, step_count FROM daily_logs 
       WHERE client_id = ? AND log_date >= DATE_SUB(CURDATE(), INTERVAL ? DAY)
       ORDER BY log_date ASC`,
      [clientId, days]
    );
    return rows;
  }
}

module.exports = new DailyLogRepository();
