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

  async findRecentUniqueByClient(clientId, limit = 20) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 50);
    const [rows] = await pool.execute(
      `SELECT
         MIN(id) AS id,
         MAX(food_name) AS food_name,
         SUBSTRING_INDEX(GROUP_CONCAT(portion_description ORDER BY logged_at DESC SEPARATOR '|||'), '|||', 1) AS portion_description,
         ROUND(AVG(calories)) AS calories,
         ROUND(AVG(protein), 1) AS protein,
         ROUND(AVG(carbs), 1) AS carbs,
         ROUND(AVG(fats), 1) AS fats,
         COUNT(*) AS times_logged,
         MAX(logged_at) AS last_logged_at
       FROM custom_meals
       WHERE client_id = ?
       GROUP BY LOWER(TRIM(food_name))
       ORDER BY last_logged_at DESC
       LIMIT ${safeLimit}`,
      [clientId]
    );
    return rows;
  }
}

module.exports = new CustomMealRepository();

