const pool = require('../src/config/database');

// Kolom yang boleh ditulis dari luar, dipetakan camelCase (API) -> snake_case (DB).
// Nilai bertanda JSON di-serialize sebelum masuk query.
const JSON_FIELDS = new Set([
  'food_dislikes',
  'food_intolerances',
  'workout_styles',
  'supplements',
  'weekly_availability',
  'workout_days',
]);

const FIELD_MAP = {
  dietaryPattern: 'dietary_pattern',
  halalRequired: 'halal_required',
  foodDislikes: 'food_dislikes',
  foodIntolerances: 'food_intolerances',
  budgetLevel: 'budget_level',
  mealFrequency: 'meal_frequency',
  supplements: 'supplements',
  maxCookingMinutes: 'max_cooking_minutes',
  equipmentAccess: 'equipment_access',
  workoutFrequency: 'workout_frequency',
  sessionDuration: 'session_duration',
  workoutStyles: 'workout_styles',
  preferredWorkoutTime: 'preferred_workout_time',
  sleepTime: 'sleep_time',
  wakeTime: 'wake_time',
  weeklyAvailability: 'weekly_availability',
  workoutDays: 'workout_days',
  scheduleUpdatedAt: 'schedule_updated_at',
};

class ClientPreferenceRepository {
  async findByUserId(userId) {
    const [rows] = await pool.execute(
      'SELECT * FROM client_preferences WHERE user_id = ?',
      [userId]
    );
    return rows[0] || null;
  }

  // Insert kalau belum ada, update hanya kolom yang dikirim kalau sudah ada.
  // PK-nya user_id, jadi satu user selalu punya satu baris preferensi.
  async upsert(userId, data) {
    const entries = Object.entries(data)
      .filter(([key]) => Object.prototype.hasOwnProperty.call(FIELD_MAP, key))
      .map(([key, value]) => [FIELD_MAP[key], value]);

    if (entries.length === 0) return this.findByUserId(userId);

    const existing = await this.findByUserId(userId);

    if (!existing) {
      const columns = ['user_id', ...entries.map(([col]) => col)];
      const placeholders = columns.map(() => '?').join(', ');
      const values = [userId, ...entries.map(([col, value]) => this.serialize(col, value))];

      await pool.execute(
        `INSERT INTO client_preferences (${columns.join(', ')}) VALUES (${placeholders})`,
        values
      );
      return this.findByUserId(userId);
    }

    const sets = entries.map(([col]) => `${col} = ?`);
    const values = entries.map(([col, value]) => this.serialize(col, value));
    values.push(userId);

    await pool.execute(
      `UPDATE client_preferences SET ${sets.join(', ')} WHERE user_id = ?`,
      values
    );
    return this.findByUserId(userId);
  }

  serialize(column, value) {
    if (value === undefined) return null;
    if (JSON_FIELDS.has(column)) {
      return value === null ? null : JSON.stringify(value);
    }
    return value;
  }

  // Bentuk respons API: field JSON sudah berupa array/objek, bukan string.
  format(row) {
    if (!row) return row;
    const out = { ...row };
    for (const column of JSON_FIELDS) {
      if (typeof out[column] === 'string') {
        try {
          out[column] = JSON.parse(out[column]);
        } catch (_) {
          // biarkan sebagai string kalau bukan JSON valid
        }
      }
    }
    // MySQL mengembalikan TINYINT(1) untuk BOOLEAN.
    out.halal_required = Boolean(out.halal_required);
    return out;
  }
}

module.exports = new ClientPreferenceRepository();
