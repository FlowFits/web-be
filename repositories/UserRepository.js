const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class UserRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM users WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByEmail(email) {
    const [rows] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
    return rows[0] || null;
  }

  async findByTrainerCode(trainerCode) {
    const [rows] = await pool.execute(
      'SELECT * FROM users WHERE trainer_code = ? AND role = "TRAINER"',
      [String(trainerCode || '').trim().toUpperCase()]
    );
    return rows[0] || null;
  }

  async setTrainerCode(id, trainerCode) {
    await pool.execute('UPDATE users SET trainer_code = ? WHERE id = ?', [trainerCode, id]);
    return this.findById(id);
  }

  async create({ email, fullName, role, passwordHash = null, avatarUrl = null, fcmToken = null }) {
    const id = uuidv4();
    await pool.execute(
      'INSERT INTO users (id, email, full_name, password_hash, role, avatar_url, fcm_token) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, email, fullName, passwordHash, role, avatarUrl, fcmToken]
    );
    return this.findById(id);
  }

  async update(id, { fullName, avatarUrl, fcmToken }) {
    const fields = [];
    const values = [];

    if (fullName !== undefined) { fields.push('full_name = ?'); values.push(fullName); }
    if (avatarUrl !== undefined) { fields.push('avatar_url = ?'); values.push(avatarUrl); }
    if (fcmToken !== undefined) { fields.push('fcm_token = ?'); values.push(fcmToken); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async updatePassword(id, passwordHash) {
    await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, id]);
    return this.findById(id);
  }

  async delete(id) {
    await pool.execute('DELETE FROM users WHERE id = ?', [id]);
  }

  async findAll() {
    const [rows] = await pool.execute('SELECT * FROM users');
    return rows;
  }

  async findByRole(role) {
    const [rows] = await pool.execute('SELECT * FROM users WHERE role = ?', [role]);
    return rows;
  }
}

module.exports = new UserRepository();
