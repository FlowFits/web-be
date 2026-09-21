const pool = require('../../src/config/database');
const { v4: uuidv4 } = require('uuid');

class MealItemRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM meal_items WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByMealPlanId(mealPlanId) {
    const [rows] = await pool.execute(
      'SELECT * FROM meal_items WHERE meal_plan_id = ? ORDER BY FIELD(meal_category, "BREAKFAST","LUNCH","DINNER","SNACK")',
      [mealPlanId]
    );
    return rows;
  }

  async create({ mealPlanId, mealCategory, foodName, portionDescription = null, calories = 0 }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO meal_items (id, meal_plan_id, meal_category, food_name, portion_description, calories)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, mealPlanId, mealCategory, foodName, portionDescription, calories]
    );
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
