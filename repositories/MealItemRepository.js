const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class MealItemRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM meal_items WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findClientIdByItemId(id) {
    const [rows] = await pool.execute(
      `SELECT wpl.client_id
       FROM meal_items mi
       JOIN meal_plans mp ON mi.meal_plan_id = mp.id
       JOIN weekly_plans wpl ON mp.weekly_plan_id = wpl.id
       WHERE mi.id = ?`,
      [id]
    );
    return rows[0] ? rows[0].client_id : null;
  }

  async findPlanInfoByItemId(id) {
    const [rows] = await pool.execute(
      `SELECT mi.id AS item_id,
              wpl.id AS weekly_plan_id,
              wpl.client_id,
              wpl.status,
              wpl.published_at
       FROM meal_items mi
       JOIN meal_plans mp ON mi.meal_plan_id = mp.id
       JOIN weekly_plans wpl ON mp.weekly_plan_id = wpl.id
       WHERE mi.id = ?`,
      [id]
    );
    return rows[0] || null;
  }

  async findByMealPlanId(mealPlanId, { includeArchived = false } = {}) {
    const filter = includeArchived ? '' : 'AND is_active = TRUE';
    const [rows] = await pool.execute(
      `SELECT * FROM meal_items
        WHERE meal_plan_id = ? ${filter}
        ORDER BY FIELD(meal_category, "BREAKFAST","LUNCH","DINNER","SNACK"), id`,
      [mealPlanId]
    );
    return rows;
  }

  async create({
    mealPlanId,
    foodId = null,
    mealCategory,
    foodName,
    portionDescription = null,
    portionG = null,
    calories = 0,
    protein = 0,
    carbs = 0,
    fats = 0,
    versionAdded = 1,
  }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO meal_items
        (id, meal_plan_id, food_id, meal_category, food_name, portion_description, portion_g,
         calories, protein, carbs, fats, is_active, version_added)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, TRUE, ?)`,
      [
        id,
        mealPlanId,
        foodId,
        mealCategory,
        foodName,
        portionDescription,
        portionG,
        Number(calories) || 0,
        Number(protein) || 0,
        Number(carbs) || 0,
        Number(fats) || 0,
        versionAdded,
      ]
    );
    return this.findById(id);
  }

  async update(id, { mealCategory, foodName, portionDescription, calories, protein, carbs, fats }) {
    const fields = [];
    const values = [];

    if (mealCategory !== undefined) { fields.push('meal_category = ?'); values.push(mealCategory); }
    if (foodName !== undefined) { fields.push('food_name = ?'); values.push(foodName); }
    if (portionDescription !== undefined) { fields.push('portion_description = ?'); values.push(portionDescription); }
    if (calories !== undefined) { fields.push('calories = ?'); values.push(Number(calories) || 0); }
    if (protein !== undefined) { fields.push('protein = ?'); values.push(Number(protein) || 0); }
    if (carbs !== undefined) { fields.push('carbs = ?'); values.push(Number(carbs) || 0); }
    if (fats !== undefined) { fields.push('fats = ?'); values.push(Number(fats) || 0); }

    if (fields.length === 0) return this.findById(id);

    values.push(id);
    await pool.execute(`UPDATE meal_items SET ${fields.join(', ')} WHERE id = ?`, values);
    return this.findById(id);
  }

  async bulkCreate(items) {
    const results = [];
    for (const item of items) {
      results.push(await this.create(item));
    }
    return results;
  }

  async archiveByMealPlanId(mealPlanId) {
    await pool.execute(
      `UPDATE meal_items
          SET is_active = FALSE, archived_at = NOW()
        WHERE meal_plan_id = ? AND is_active = TRUE`,
      [mealPlanId]
    );
  }

  async archive(id) {
    await pool.execute(
      `UPDATE meal_items
          SET is_active = FALSE, archived_at = NOW()
        WHERE id = ?`,
      [id]
    );
    return this.findById(id);
  }

  async hasUserLogs(mealPlanId) {
    const [rows] = await pool.execute(
      `SELECT COUNT(*) AS n
         FROM daily_meal_logs dml
         JOIN meal_items mi ON dml.meal_item_id = mi.id
        WHERE mi.meal_plan_id = ?`,
      [mealPlanId]
    );
    return Number(rows[0].n) > 0;
  }

  async delete(id) {
    await pool.execute('DELETE FROM meal_items WHERE id = ?', [id]);
  }

  async deleteByMealPlanId(mealPlanId) {
    await pool.execute('DELETE FROM meal_items WHERE meal_plan_id = ?', [mealPlanId]);
  }
}

module.exports = new MealItemRepository();
