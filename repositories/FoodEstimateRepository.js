const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class FoodEstimateRepository {
  async findByNormalizedKey(normalizedKey) {
    const [rows] = await pool.execute(
      `SELECT * FROM food_estimates_cache WHERE normalized_key = ? LIMIT 1`,
      [normalizedKey]
    );
    return rows[0] || null;
  }

  async searchByName(q, limit = 10) {
    const safeLimit = Math.min(Math.max(Number(limit) || 10, 1), 50);
    const trimmed = String(q || '').trim();
    if (!trimmed) return [];
    const [rows] = await pool.execute(
      `SELECT * FROM food_estimates_cache
       WHERE food_name LIKE ? OR normalized_key LIKE ?
       ORDER BY usage_count DESC, updated_at DESC
       LIMIT ${safeLimit}`,
      [`%${trimmed}%`, `%${trimmed.toLowerCase()}%`]
    );
    return rows;
  }

  async upsertEstimate({
    normalizedKey,
    foodName,
    defaultPortionLabel = '1 porsi sedang',
    estimatedGrams = 150,
    calories = 0,
    protein = 0,
    carbs = 0,
    fats = 0,
    confidence = 'medium',
    source = 'ai',
    notes = null,
  }) {
    const existing = await this.findByNormalizedKey(normalizedKey);
    if (existing) {
      await pool.execute(
        `UPDATE food_estimates_cache
         SET usage_count = usage_count + 1
         WHERE id = ?`,
        [existing.id]
      );
      return this.findByNormalizedKey(normalizedKey);
    }

    const id = uuidv4();
    await pool.execute(
      `INSERT INTO food_estimates_cache
        (id, normalized_key, food_name, default_portion_label, estimated_grams, calories, protein, carbs, fats, confidence, source, notes, usage_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        id,
        normalizedKey,
        foodName,
        defaultPortionLabel,
        Math.round(Number(estimatedGrams) || 150),
        Math.round(Number(calories) || 0),
        Number(protein) || 0,
        Number(carbs) || 0,
        Number(fats) || 0,
        confidence,
        source,
        notes,
      ]
    );
    return this.findByNormalizedKey(normalizedKey);
  }

  async incrementUsage(id) {
    await pool.execute(
      `UPDATE food_estimates_cache SET usage_count = usage_count + 1 WHERE id = ?`,
      [id]
    );
  }
}

module.exports = new FoodEstimateRepository();
