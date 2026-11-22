const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class OtpRepository {
  async save({ identifier, value, expiresAt, type = 'forget-password' }) {
    const id = uuidv4();
    // Invalidate prior codes for this identifier
    await pool.execute('DELETE FROM verification WHERE identifier = ?', [identifier]);
    await pool.execute(
      'INSERT INTO verification (id, identifier, value, type, expires_at) VALUES (?, ?, ?, ?, ?)',
      [id, identifier, value, type, expiresAt]
    );
    return { id, identifier, value, type, expiresAt };
  }

  async findValid(identifier, value, type = 'forget-password') {
    const [rows] = await pool.execute(
      'SELECT * FROM verification WHERE identifier = ? AND value = ? AND type = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [identifier, value, type]
    );
    return rows[0] || null;
  }

  async invalidate(identifier) {
    await pool.execute('DELETE FROM verification WHERE identifier = ?', [identifier]);
  }
}

module.exports = new OtpRepository();

