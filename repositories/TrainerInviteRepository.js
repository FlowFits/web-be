const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class TrainerInviteRepository {
  async create({ trainerId, clientEmail, inviteCode, expiresAt }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO trainer_invites (id, trainer_id, client_email, invite_code, status, expires_at)
       VALUES (?, ?, ?, ?, 'PENDING', ?)`,
      [id, trainerId, clientEmail.toLowerCase(), inviteCode, expiresAt]
    );
    return this.findById(id);
  }

  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM trainer_invites WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByCode(inviteCode) {
    const [rows] = await pool.execute('SELECT * FROM trainer_invites WHERE invite_code = ?', [inviteCode.toUpperCase()]);
    return rows[0] || null;
  }

  async findByTrainerId(trainerId) {
    const [rows] = await pool.execute(
      'SELECT * FROM trainer_invites WHERE trainer_id = ? ORDER BY created_at DESC',
      [trainerId]
    );
    return rows;
  }

  async updateStatus(id, status) {
    await pool.execute('UPDATE trainer_invites SET status = ? WHERE id = ?', [status, id]);
    return this.findById(id);
  }

  async delete(id) {
    await pool.execute('DELETE FROM trainer_invites WHERE id = ?', [id]);
  }
}

module.exports = new TrainerInviteRepository();

