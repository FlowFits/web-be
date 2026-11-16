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

  async findByMealPlanId(mealPlanId) {
    const [rows] = await pool.execute(
      'SELECT * FROM meal_items WHERE meal_plan_id = ? ORDER BY FIELD(meal_category, "BREAKFAST","LUNCH","DINNER","SNACK")',
      [mealPlanId]
    );
    return rows;
  }

  async create({ mealPlanId, mealCategory, foodName, portionDescription = null, calories = 0, protein = 0, carbs = 0, fats = 0 }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO meal_items (id, meal_plan_id, meal_category, food_name, portion_description, calories, protein, carbs, fats)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, mealPlanId, mealCategory, foodName, portionDescription, Number(calories) || 0, Number(protein) || 0, Number(carbs) || 0, Number(fats) || 0]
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
      const created = await this.create(item);
      results.push(created);
    }
    return results;
  }

  async delete(id) {
    await pool.execute('DELETE FROM meal_items WHERE id = ?', [id]);
  }

  async deleteByMealPlanId(mealPlanId) {
    await pool.execute('DELETE FROM meal_items WHERE meal_plan_id = ?', [mealPlanId]);
  }
}

module.exports = new MealItemRepository();
