const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class TrainerInviteRepository {
  async create({
    trainerId,
    clientId = null,
    clientEmail,
    inviteCode,
    initiatedBy = 'TRAINER',
    expiresAt,
  }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO trainer_invites (id, trainer_id, client_id, client_email, invite_code, initiated_by, status, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)`,
      [id, trainerId, clientId, clientEmail.toLowerCase(), inviteCode, initiatedBy, expiresAt]
    );
    return this.findById(id);
  }

  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM trainer_invites WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByCode(inviteCode) {
    const [rows] = await pool.execute(
      'SELECT * FROM trainer_invites WHERE invite_code = ?',
      [String(inviteCode || '').trim().toUpperCase()]
    );
    return rows[0] || null;
  }

  async findByTrainerId(trainerId) {
    const [rows] = await pool.execute(
      `SELECT ti.*,
              COALESCE(u_by_id.full_name, u_by_email.full_name) AS client_name,
              COALESCE(u_by_id.avatar_url, u_by_email.avatar_url) AS client_avatar_url
         FROM trainer_invites ti
         LEFT JOIN users u_by_id ON u_by_id.id = ti.client_id
         LEFT JOIN users u_by_email ON LOWER(u_by_email.email) = LOWER(ti.client_email) AND u_by_email.role = 'CLIENT'
        WHERE ti.trainer_id = ?
        ORDER BY ti.created_at DESC`,
      [trainerId]
    );
    return rows;
  }

  async findPendingForClientEmail(clientEmail) {
    const [rows] = await pool.execute(
      `SELECT ti.*,
              t.full_name AS trainer_name,
              t.email AS trainer_email,
              t.avatar_url AS trainer_avatar_url,
              t.trainer_code AS trainer_code
         FROM trainer_invites ti
         JOIN users t ON t.id = ti.trainer_id
        WHERE ti.initiated_by = 'TRAINER'
          AND ti.status = 'PENDING'
          AND LOWER(ti.client_email) = LOWER(?)
          AND ti.expires_at > NOW()
        ORDER BY ti.created_at DESC`,
      [clientEmail]
    );
    return rows;
  }

  async findPendingClientRequest(trainerId, clientId) {
    const [rows] = await pool.execute(
      `SELECT * FROM trainer_invites
        WHERE trainer_id = ?
          AND client_id = ?
          AND initiated_by = 'CLIENT'
          AND status = 'PENDING'
          AND expires_at > NOW()
        LIMIT 1`,
      [trainerId, clientId]
    );
    return rows[0] || null;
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
