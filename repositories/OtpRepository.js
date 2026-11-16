const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class OtpRepository {
  async save({ identifier, value, expiresAt }) {
    const id = uuidv4();
    // Invalidate prior codes for this identifier
    await pool.execute('DELETE FROM verification WHERE identifier = ?', [identifier]);
    await pool.execute(
      'INSERT INTO verification (id, identifier, value, expires_at) VALUES (?, ?, ?, ?)',
      [id, identifier, value, expiresAt]
    );
    return { id, identifier, value, expiresAt };
  }

  async findValid(identifier, value) {
    const [rows] = await pool.execute(
      'SELECT * FROM verification WHERE identifier = ? AND value = ? AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1',
      [identifier, value]
    );
    return rows[0] || null;
  }

  async invalidate(identifier) {
    await pool.execute('DELETE FROM verification WHERE identifier = ?', [identifier]);
  }
}

module.exports = new OtpRepository();

