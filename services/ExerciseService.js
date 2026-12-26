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

const REQUIRED_TEXT_FIELDS = [
  { key: 'exerciseName', label: 'exerciseName', max: 255 },
  { key: 'bodyPart', label: 'bodyPart', max: 50 },
  { key: 'equipment', label: 'equipment', max: 50 },
  { key: 'exerciseType', label: 'exerciseType', max: 50 },
];

function normalizeExercisePayload(input, { partial = false } = {}) {
  const data = input || {};
  const result = {};

  for (const { key, label, max } of REQUIRED_TEXT_FIELDS) {
    if (!partial || data[key] !== undefined) {
      const value = String(data[key] ?? '').trim();
      if (!value) throw new ApiError(400, `${label} wajib diisi`);
      if (value.length > max) {
        throw new ApiError(400, `${label} maksimal ${max} karakter`);
      }
      result[key] = value;
    }
  }

  if (!partial || data.level !== undefined) {
    const level = String(data.level ?? '').trim();
    if (!VALID_LEVELS.has(level)) {
      throw new ApiError(400, 'level harus Beginner, Intermediate, atau Expert');
    }
    result.level = level;
  }

  if (!partial || data.description !== undefined) {
    const rawDescription = data.description;
    const description = rawDescription === undefined || rawDescription === null
      ? ''
      : String(rawDescription).trim();
    if (description.length > 5000) {
      throw new ApiError(400, 'description maksimal 5000 karakter');
    }
    result.description = description || null;
  }

  return result;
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

  async create(payload = {}) {
    const data = normalizeExercisePayload(payload);

    const duplicate = await exerciseRepository.findByName(data.exerciseName);
    if (duplicate) {
      throw new ApiError(409, 'Nama latihan sudah ada di katalog');
    }

    let created = null;
    let lastError = null;
    for (let attempt = 0; attempt < 3 && !created; attempt += 1) {
      const exerciseId = await exerciseRepository.nextExerciseId();
      try {
        created = await exerciseRepository.create({ exerciseId, ...data });
      } catch (err) {
        if (err.code !== 'ER_DUP_ENTRY') throw err;
        lastError = err;
        const duplicateNow = await exerciseRepository.findByName(data.exerciseName);
        if (duplicateNow) {
          throw new ApiError(409, 'Nama latihan sudah ada di katalog');
        }
      }
    }

    if (!created) {
      if (lastError) throw lastError;
      throw new ApiError(409, 'Gagal membuat ID latihan unik, silakan coba lagi');
    }
    return formatExercise(created);
  }

  async update(exerciseId, payload = {}) {
    const id = String(exerciseId || '').trim();
    if (!id) throw new ApiError(400, 'exerciseId wajib diisi');

    const existing = await exerciseRepository.findById(id);
    if (!existing) throw new ApiError(404, 'Exercise tidak ditemukan');

    const data = normalizeExercisePayload(payload, { partial: true });
    if (Object.keys(data).length === 0) {
      throw new ApiError(400, 'Minimal satu field harus diisi');
    }

    const nextName = data.exerciseName ?? existing.exercise_name;
    const duplicate = await exerciseRepository.findByName(nextName);
    if (duplicate && duplicate.exercise_id !== id) {
      throw new ApiError(409, 'Nama latihan sudah ada di katalog');
    }

    const updated = await exerciseRepository.update(id, data);
    return formatExercise(updated);
  }

  async delete(exerciseId) {
    const id = String(exerciseId || '').trim();
    if (!id) throw new ApiError(400, 'exerciseId wajib diisi');

    const existing = await exerciseRepository.findById(id);
    if (!existing) throw new ApiError(404, 'Exercise tidak ditemukan');

    await exerciseRepository.delete(id);
  }
}

module.exports = new ExerciseService();
