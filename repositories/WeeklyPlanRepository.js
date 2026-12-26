const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

const PUBLISHED_FILTER = `status IN ('APPROVED', 'OVERRIDDEN')
  AND published_at IS NOT NULL
  AND published_at <= NOW()`;

class WeeklyPlanRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM weekly_plans WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByClientId(clientId, limit = 10, { publishedOnly = false } = {}) {
    const filter = publishedOnly ? `AND ${PUBLISHED_FILTER}` : '';
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans
        WHERE client_id = ? ${filter}
        ORDER BY week_number DESC, start_date DESC
        LIMIT ?`,
      [clientId, limit]
    );
    return rows;
  }

  async findByClientAndDate(clientId, date, { publishedOnly = false } = {}) {
    const filter = publishedOnly ? `AND ${PUBLISHED_FILTER}` : '';
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans
        WHERE client_id = ? AND start_date <= ? AND end_date >= ? ${filter}
        ORDER BY week_number DESC LIMIT 1`,
      [clientId, date, date]
    );
    if (rows[0]) return rows[0];
    return this.findActiveByClientId(clientId, { publishedOnly });
  }

  async findActiveByClientId(clientId, { publishedOnly = false } = {}) {
    const filter = publishedOnly ? `AND ${PUBLISHED_FILTER}` : '';
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans
        WHERE client_id = ? ${filter}
        ORDER BY week_number DESC, start_date DESC LIMIT 1`,
      [clientId]
    );
    return rows[0] || null;
  }

  async countByClientId(clientId) {
    const [rows] = await pool.execute(
      'SELECT COUNT(*) AS n FROM weekly_plans WHERE client_id = ?',
      [clientId]
    );
    return Number(rows[0].n);
  }

  async findMaxWeekNumber(clientId) {
    const [rows] = await pool.execute(
      'SELECT COALESCE(MAX(week_number), 0) AS n FROM weekly_plans WHERE client_id = ?',
      [clientId]
    );
    return Number(rows[0].n);
  }

  async findByClientAndWeekStart(clientId, startDate) {
    const [rows] = await pool.execute(
      'SELECT * FROM weekly_plans WHERE client_id = ? AND start_date = ? ORDER BY created_at DESC LIMIT 1',
      [clientId, startDate]
    );
    return rows[0] || null;
  }

  async findByTrainerId(trainerId) {
    const [rows] = await pool.execute(
      `SELECT wp.*, u.full_name as client_name
       FROM weekly_plans wp
       JOIN users u ON wp.client_id = u.id
       WHERE wp.trainer_id = ?
       ORDER BY wp.week_number DESC, wp.start_date DESC`,
      [trainerId]
    );
    return rows;
  }

  async findAll({ clientId = null, trainerId = null, limit = 100 } = {}) {
    const conditions = [];
    const params = [];

    if (clientId) {
      conditions.push('wp.client_id = ?');
      params.push(clientId);
    }
    if (trainerId) {
      conditions.push('wp.trainer_id = ?');
      params.push(trainerId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 100, 1), 500);

    const [rows] = await pool.execute(
      `SELECT wp.*,
              uc.full_name AS client_name,
              ut.full_name AS trainer_name
         FROM weekly_plans wp
         JOIN users uc ON wp.client_id = uc.id
         LEFT JOIN users ut ON wp.trainer_id = ut.id
        ${whereClause}
        ORDER BY wp.week_number DESC, wp.start_date DESC, wp.created_at DESC
        LIMIT ${safeLimit}`,
      params
    );
    return rows;
  }

  async create({
    clientId,
    trainerId = null,
    weekNumber,
    startDate,
    endDate,
    status = 'DRAFT',
    reviewState = 'PENDING_REVIEW',
    reviewDeadlineAt = null,
    publishAt = null,
    publishedAt = null,
    editLockedAt = null,
    currentVersion = 1,
    publishedVersion = 0,
    publishedBy = null,
    aiMeta = null,
    aiRawResponse = null,
    evalMessage = null,
  }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO weekly_plans
        (id, client_id, trainer_id, week_number, start_date, end_date, status,
         review_state, review_deadline_at, publish_at, published_at, edit_locked_at,
         current_version, published_version, published_by, ai_meta, ai_raw_response, eval_message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        clientId,
        trainerId,
        weekNumber,
        startDate,
        endDate,
        status,
        reviewState,
        reviewDeadlineAt,
        publishAt,
        publishedAt,
        editLockedAt,
        currentVersion,
        publishedVersion,
        publishedBy,
        aiMeta ? JSON.stringify(aiMeta) : null,
        aiRawResponse ? JSON.stringify(aiRawResponse) : null,
        evalMessage,
      ]
    );
    return this.findById(id);
  }

  async updateStatus(id, status) {
    await pool.execute('UPDATE weekly_plans SET status = ? WHERE id = ?', [status, id]);
    return this.findById(id);
  }

  async update(id, {
    weekNumber,
    startDate,
    endDate,
    evalMessage,
    aiRawResponse,
    aiMeta,
    status,
    reviewState,
    reviewDeadlineAt,
    publishAt,
    publishedAt,
    editLockedAt,
    currentVersion,
    publishedVersion,
    publishedBy,
  }) {
    const fields = [];
    const values = [];

    if (weekNumber !== undefined) { fields.push('week_number = ?'); values.push(weekNumber); }
    if (startDate !== undefined) { fields.push('start_date = ?'); values.push(startDate); }
    if (endDate !== undefined) { fields.push('end_date = ?'); values.push(endDate); }
    if (evalMessage !== undefined) { fields.push('eval_message = ?'); values.push(evalMessage); }
    if (aiRawResponse !== undefined) { fields.push('ai_raw_response = ?'); values.push(JSON.stringify(aiRawResponse)); }
    if (aiMeta !== undefined) { fields.push('ai_meta = ?'); values.push(JSON.stringify(aiMeta)); }
    if (status !== undefined) { fields.push('status = ?'); values.push(status); }
    if (reviewState !== undefined) { fields.push('review_state = ?'); values.push(reviewState); }
    if (reviewDeadlineAt !== undefined) { fields.push('review_deadline_at = ?'); values.push(reviewDeadlineAt); }
    if (publishAt !== undefined) { fields.push('publish_at = ?'); values.push(publishAt); }
    if (publishedAt !== undefined) { fields.push('published_at = ?'); values.push(publishedAt); }
    if (editLockedAt !== undefined) { fields.push('edit_locked_at = ?'); values.push(editLockedAt); }
    if (currentVersion !== undefined) { fields.push('current_version = ?'); values.push(currentVersion); }
    if (publishedVersion !== undefined) { fields.push('published_version = ?'); values.push(publishedVersion); }
    if (publishedBy !== undefined) { fields.push('published_by = ?'); values.push(publishedBy); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE weekly_plans SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async publish(id, { publishedBy = null, reviewState = 'AI_PUBLISHED_PENDING_EDIT' } = {}) {
    await pool.execute(
      `UPDATE weekly_plans
          SET status = 'APPROVED',
              review_state = ?,
              published_at = COALESCE(published_at, NOW()),
              published_version = current_version,
              published_by = ?
        WHERE id = ?`,
      [reviewState, publishedBy, id]
    );
    return this.findById(id);
  }

  async schedulePublish(id, { publishAt, editLockedAt = null, reviewDeadlineAt = null }) {
    await pool.execute(
      `UPDATE weekly_plans
          SET publish_at = ?,
              edit_locked_at = ?,
              review_deadline_at = ?,
              review_state = 'SCHEDULED'
        WHERE id = ?`,
      [publishAt, editLockedAt, reviewDeadlineAt, id]
    );
    return this.findById(id);
  }

  async lockEditing(id) {
    await pool.execute(
      `UPDATE weekly_plans
          SET review_state = 'LOCKED',
              edit_locked_at = COALESCE(edit_locked_at, NOW())
        WHERE id = ?`,
      [id]
    );
    return this.findById(id);
  }

  async setVersion(id, version, { publishedVersion } = {}) {
    await pool.execute(
      `UPDATE weekly_plans
          SET current_version = ?,
              published_version = ?
        WHERE id = ?`,
      [version, publishedVersion === undefined ? version : publishedVersion, id]
    );
    return this.findById(id);
  }

  async findDueForPublish() {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans
        WHERE publish_at IS NOT NULL
          AND publish_at <= NOW()
          AND published_at IS NULL
        ORDER BY publish_at ASC
        LIMIT 50`
    );
    return rows;
  }

  async findDueForLock() {
    const [rows] = await pool.execute(
      `SELECT * FROM weekly_plans
        WHERE edit_locked_at IS NOT NULL
          AND edit_locked_at <= NOW()
          AND review_state <> 'LOCKED'
        ORDER BY edit_locked_at ASC
        LIMIT 50`
    );
    return rows;
  }

  async findPlansEndingOn(endDate) {
    const [rows] = await pool.execute(
      'SELECT * FROM weekly_plans WHERE end_date = ? ORDER BY client_id',
      [endDate]
    );
    return rows;
  }

  async markAsRead(id) {
    await pool.execute('UPDATE weekly_plans SET is_read_by_client = true WHERE id = ?', [id]);
  }

  async delete(id) {
    await pool.execute('DELETE FROM weekly_plans WHERE id = ?', [id]);
  }
}

module.exports = new WeeklyPlanRepository();
