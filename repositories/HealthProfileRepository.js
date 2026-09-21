const pool = require('../../src/config/database');
const { v4: uuidv4 } = require('uuid');

class HealthProfileRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM health_profiles WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByUserId(userId) {
    const [rows] = await pool.execute('SELECT * FROM health_profiles WHERE user_id = ?', [userId]);
    return rows[0] || null;
  }

  async create({ userId, currentWeight, height, goal, injuries = [], allergies = [] }) {
    const id = uuidv4();
    await pool.execute(
      'INSERT INTO health_profiles (id, user_id, current_weight, height, goal, injuries, allergies) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, userId, currentWeight, height, goal, JSON.stringify(injuries), JSON.stringify(allergies)]
    );
    return this.findById(id);
  }

  async update(userId, { currentWeight, height, goal, injuries, allergies }) {
    const fields = [];
    const values = [];

    if (currentWeight !== undefined) { fields.push('current_weight = ?'); values.push(currentWeight); }
    if (height !== undefined) { fields.push('height = ?'); values.push(height); }
    if (goal !== undefined) { fields.push('goal = ?'); values.push(goal); }
    if (injuries !== undefined) { fields.push('injuries = ?'); values.push(JSON.stringify(injuries)); }
    if (allergies !== undefined) { fields.push('allergies = ?'); values.push(JSON.stringify(allergies)); }

    if (fields.length === 0) return this.findByUserId(userId);

    values.push(userId);
    await pool.execute(`UPDATE health_profiles SET ${fields.join(', ')} WHERE user_id = ?`, values);
    return this.findByUserId(userId);
  }

  async delete(userId) {
    await pool.execute('DELETE FROM health_profiles WHERE user_id = ?', [userId]);
  }
}

module.exports = new HealthProfileRepository();
