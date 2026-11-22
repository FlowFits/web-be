const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class HealthProfileRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM health_profiles WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByUserId(userId) {
    const [rows] = await pool.execute('SELECT * FROM health_profiles WHERE user_id = ?', [userId]);
    return rows[0] || null;
  }

  async create({
    userId,
    currentWeight,
    height,
    goal,
    injuries = [],
    allergies = [],
    age = null,
    gender = null,
    activityLevel = null,
    experienceLevel = null,
    targetWeightKg = null,
    targetDate = null,
    bmi = null,
  }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO health_profiles
        (id, user_id, current_weight, height, goal, injuries, allergies,
         age, gender, activity_level, experience_level, target_weight_kg, target_date, bmi)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        currentWeight,
        height,
        goal,
        JSON.stringify(injuries),
        JSON.stringify(allergies),
        age,
        gender,
        activityLevel,
        experienceLevel,
        targetWeightKg,
        targetDate,
        bmi,
      ]
    );
    return this.findById(id);
  }

  async update(userId, {
    currentWeight,
    height,
    goal,
    injuries,
    allergies,
    age,
    gender,
    activityLevel,
    experienceLevel,
    targetWeightKg,
    targetDate,
    bmi,
  }) {
    const fields = [];
    const values = [];

    if (currentWeight !== undefined) { fields.push('current_weight = ?'); values.push(currentWeight); }
    if (height !== undefined) { fields.push('height = ?'); values.push(height); }
    if (goal !== undefined) { fields.push('goal = ?'); values.push(goal); }
    if (injuries !== undefined) { fields.push('injuries = ?'); values.push(JSON.stringify(injuries)); }
    if (allergies !== undefined) { fields.push('allergies = ?'); values.push(JSON.stringify(allergies)); }
    if (age !== undefined) { fields.push('age = ?'); values.push(age); }
    if (gender !== undefined) { fields.push('gender = ?'); values.push(gender); }
    if (activityLevel !== undefined) { fields.push('activity_level = ?'); values.push(activityLevel); }
    if (experienceLevel !== undefined) { fields.push('experience_level = ?'); values.push(experienceLevel); }
    if (targetWeightKg !== undefined) { fields.push('target_weight_kg = ?'); values.push(targetWeightKg); }
    if (targetDate !== undefined) { fields.push('target_date = ?'); values.push(targetDate); }
    if (bmi !== undefined) { fields.push('bmi = ?'); values.push(bmi); }

    if (fields.length === 0) return this.findByUserId(userId);

    values.push(userId);
    await pool.execute(`UPDATE health_profiles SET ${fields.join(', ')} WHERE user_id = ?`, values);
    return this.findByUserId(userId);
  }

  async delete(userId) {
    await pool.execute('DELETE FROM health_profiles WHERE user_id = ?', [userId]);
  }
}

module.exports = new HealthProfileRepository();
