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

  async create({ email, fullName, role, passwordHash = null, avatarUrl = null, fcmToken = null, emailVerified = true }) {
    const id = uuidv4();
    await pool.execute(
      'INSERT INTO users (id, email, full_name, password_hash, role, avatar_url, fcm_token, email_verified) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, email, fullName, passwordHash, role, avatarUrl, fcmToken, emailVerified ? 1 : 0]
    );
    return this.findById(id);
  }

  async markEmailVerified(id) {
    await pool.execute('UPDATE users SET email_verified = 1 WHERE id = ?', [id]);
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
