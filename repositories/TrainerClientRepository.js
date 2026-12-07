const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class TrainerClientRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM trainer_clients WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByTrainerId(trainerId) {
    const [rows] = await pool.execute(
      `SELECT tc.*, u.full_name as client_name, u.email as client_email, u.avatar_url as client_avatar
       FROM trainer_clients tc
       JOIN users u ON tc.client_id = u.id
       WHERE tc.trainer_id = ? AND tc.is_active = true`,
      [trainerId]
    );
    return rows;
  }

  async findByClientId(clientId) {
    const [rows] = await pool.execute(
      `SELECT tc.*, u.full_name as trainer_name, u.email as trainer_email
       FROM trainer_clients tc
       JOIN users u ON tc.trainer_id = u.id
       WHERE tc.client_id = ? AND tc.is_active = true`,
      [clientId]
    );
    return rows;
  }

  async findRelationship(trainerId, clientId) {
    const [rows] = await pool.execute(
      'SELECT * FROM trainer_clients WHERE trainer_id = ? AND client_id = ?',
      [trainerId, clientId]
    );
    return rows[0] || null;
  }

  async exists(trainerId, clientId) {
    const [rows] = await pool.execute(
      'SELECT 1 FROM trainer_clients WHERE trainer_id = ? AND client_id = ? AND is_active = true LIMIT 1',
      [trainerId, clientId]
    );
    return rows.length > 0;
  }

  async create({ trainerId, clientId }) {
    const id = uuidv4();
    await pool.execute(
      'INSERT INTO trainer_clients (id, trainer_id, client_id) VALUES (?, ?, ?)',
      [id, trainerId, clientId]
    );
    return this.findById(id);
  }

  async reactivate(id) {
    await pool.execute('UPDATE trainer_clients SET is_active = true WHERE id = ?', [id]);
    return this.findById(id);
  }

  async deactivate(id) {
    await pool.execute('UPDATE trainer_clients SET is_active = false WHERE id = ?', [id]);
  }

  async getTrainerClientCount(trainerId) {
    const [rows] = await pool.execute(
      'SELECT COUNT(*) as count FROM trainer_clients WHERE trainer_id = ? AND is_active = true',
      [trainerId]
    );
    return rows[0].count;
  }
}

module.exports = new TrainerClientRepository();
