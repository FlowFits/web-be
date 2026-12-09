const exerciseRepository = require('../repositories/ExerciseRepository');
const { ApiError } = require('../middleware/errorHandler');

const VALID_LEVELS = new Set(['Beginner', 'Intermediate', 'Expert']);

function buildFallbackDescription(row) {
  const name = row.exercise_name || 'Gerakan ini';
  const bodyPart = (row.body_part || 'otot target').toLowerCase();
  const equipment = (row.equipment || 'Bodyweight').toLowerCase();
  const level = (row.level || 'Intermediate').toLowerCase();
  const type = (row.exercise_type || 'Strength').toLowerCase();
  return `${name} is a ${level}-level ${type} exercise for the ${bodyPart} performed using ${equipment}. Focus on controlled tempo, stable core bracing, and full range of motion throughout every repetition.`;
}

function formatExercise(row) {
  const desc = row.description && String(row.description).trim()
    ? String(row.description).trim()
    : buildFallbackDescription(row);
  return {
    exerciseId: row.exercise_id,
    exerciseName: row.exercise_name,
    bodyPart: row.body_part,
    equipment: row.equipment,
    level: row.level,
    exerciseType: row.exercise_type,
    description: desc,
  };
}

class ExerciseService {
  async search(query = {}) {
    if (query.level && !VALID_LEVELS.has(String(query.level))) {
      throw new ApiError(
        400,
        'level harus Beginner, Intermediate, atau Expert'
      );
    }

    const result = await exerciseRepository.search({
      q: query.q,
      bodyPart: query.bodyPart || query.body_part || null,
      equipment: query.equipment || null,
      level: query.level || null,
      exerciseType: query.exerciseType || query.exercise_type || null,
      limit: query.limit,
      offset: query.offset,
    });

    const filters = await exerciseRepository.getFilterOptions();

    return {
      exercises: result.rows.map(formatExercise),
      filters,
      pagination: {
        total: result.total,
        limit: result.limit,
        offset: result.offset,
      },
    };
  }

  async getById(exerciseId) {
    const row = await exerciseRepository.findById(exerciseId);
    if (!row) throw new ApiError(404, 'Exercise tidak ditemukan');
    return formatExercise(row);
  }
}

module.exports = new ExerciseService();
