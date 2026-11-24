const pool = require('../src/config/database');

/**
 * Repository katalog latihan (`exercises`).
 *
 * Tabel ini berisi hasil normalisasi dataset workout dan dipakai juga oleh
 * AI weekly plan generator. Endpoint publik hanya membaca data.
 */
class ExerciseRepository {
  async search({
    q = '',
    bodyPart = null,
    equipment = null,
    level = null,
    exerciseType = null,
    limit = 30,
    offset = 0,
  } = {}) {
    const where = [];
    const params = [];

    const keyword = String(q || '').trim();
    if (keyword) {
      const like = `%${keyword}%`;
      where.push(
        '(exercise_name LIKE ? OR description LIKE ? OR body_part LIKE ? OR equipment LIKE ?)'
      );
      params.push(like, like, like, like);
    }

    if (bodyPart) {
      where.push('body_part = ?');
      params.push(String(bodyPart));
    }
    if (equipment) {
      where.push('equipment = ?');
      params.push(String(equipment));
    }
    if (level) {
      where.push('level = ?');
      params.push(String(level));
    }
    if (exerciseType) {
      where.push('exercise_type = ?');
      params.push(String(exerciseType));
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const safeOffset = Math.max(Number(offset) || 0, 0);

    const [rows] = await pool.execute(
      `SELECT exercise_id, exercise_name, body_part, equipment, level,
              exercise_type, description
         FROM exercises
        ${whereSql}
        ORDER BY exercise_name ASC
        LIMIT ${safeLimit} OFFSET ${safeOffset}`,
      params
    );

    const [countRows] = await pool.execute(
      `SELECT COUNT(*) AS total FROM exercises ${whereSql}`,
      params
    );

    return {
      rows,
      total: Number(countRows[0]?.total) || 0,
      limit: safeLimit,
      offset: safeOffset,
    };
  }

  async getFilterOptions() {
    const [bodyParts] = await pool.execute(
      'SELECT DISTINCT body_part FROM exercises ORDER BY body_part ASC'
    );
    const [equipment] = await pool.execute(
      'SELECT DISTINCT equipment FROM exercises ORDER BY equipment ASC'
    );
    const [levels] = await pool.execute(
      'SELECT DISTINCT level FROM exercises ORDER BY FIELD(level, "Beginner", "Intermediate", "Expert")'
    );
    const [types] = await pool.execute(
      'SELECT DISTINCT exercise_type FROM exercises ORDER BY exercise_type ASC'
    );

    return {
      bodyParts: bodyParts.map((row) => row.body_part),
      equipment: equipment.map((row) => row.equipment),
      levels: levels.map((row) => row.level),
      exerciseTypes: types.map((row) => row.exercise_type),
    };
  }

  async findById(exerciseId) {
    const [rows] = await pool.execute(
      `SELECT exercise_id, exercise_name, body_part, equipment, level,
              exercise_type, description
         FROM exercises
        WHERE exercise_id = ?
        LIMIT 1`,
      [exerciseId]
    );
    return rows[0] || null;
  }
}

module.exports = new ExerciseRepository();
