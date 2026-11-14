const pool = require('../src/config/database');
const { v4: uuidv4 } = require('uuid');

class CustomMealRepository {
  async findById(id) {
    const [rows] = await pool.execute('SELECT * FROM custom_meals WHERE id = ?', [id]);
    return rows[0] || null;
  }

  async findByDailyLogId(dailyLogId) {
    const [rows] = await pool.execute(
      'SELECT * FROM custom_meals WHERE daily_log_id = ? ORDER BY logged_at ASC',
      [dailyLogId]
    );
    return rows;
  }

  async findByClientAndDate(clientId, date) {
    const [rows] = await pool.execute(
      `SELECT cm.*
       FROM custom_meals cm
       JOIN daily_logs dl ON cm.daily_log_id = dl.id
       WHERE cm.client_id = ? AND dl.log_date = ?
       ORDER BY cm.logged_at ASC`,
      [clientId, date]
    );
    return rows;
  }

  async create({ clientId, dailyLogId, mealCategory, foodName, portionDescription = null, calories = 0, protein = 0, carbs = 0, fats = 0 }) {
    const id = uuidv4();
    await pool.execute(
      `INSERT INTO custom_meals (id, client_id, daily_log_id, meal_category, food_name, portion_description, calories, protein, carbs, fats)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, clientId, dailyLogId, mealCategory, foodName, portionDescription, Number(calories) || 0, Number(protein) || 0, Number(carbs) || 0, Number(fats) || 0]
    );
    return this.findById(id);
  }

  async delete(id) {
    await pool.execute('DELETE FROM custom_meals WHERE id = ?', [id]);
  }
}

module.exports = new CustomMealRepository();

