const pool = require('../src/config/database');

class FoodRepository {
  async search({ q = '', menuType = null, limit = 20, offset = 0 } = {}) {
    const safeLimit = Math.min(Math.max(Number(limit) || 20, 1), 100);
    const safeOffset = Math.max(Number(offset) || 0, 0);
    const trimmed = String(q || '').trim();

    const conditions = [];
    const params = [];

    if (trimmed) {
      conditions.push('food_name LIKE ?');
      params.push(`%${trimmed}%`);
    }

    if (menuType) {
      conditions.push('menu_type = ?');
      params.push(menuType);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Ranking: exact match -> prefix match -> alphabetical
    let orderClause = 'ORDER BY food_name ASC';
    const orderParams = [];
    if (trimmed) {
      orderClause = `ORDER BY
        CASE
          WHEN LOWER(food_name) = LOWER(?) THEN 0
          WHEN LOWER(food_name) LIKE LOWER(?) THEN 1
          ELSE 2
        END,
        CHAR_LENGTH(food_name) ASC,
        food_name ASC`;
      orderParams.push(trimmed, `${trimmed}%`);
    }

    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM foods ${whereClause}`,
      params
    );

    const [rows] = await pool.execute(
      `SELECT food_id, food_name, menu_type,
              calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
       FROM foods
       ${whereClause}
       ${orderClause}
       LIMIT ${safeLimit} OFFSET ${safeOffset}`,
      [...params, ...orderParams]
    );

    return { rows, total: Number(total) || 0, limit: safeLimit, offset: safeOffset };
  }

  async findById(foodId) {
    const [rows] = await pool.execute(
      `SELECT food_id, food_name, menu_type,
              calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
       FROM foods
       WHERE food_id = ?`,
      [foodId]
    );
    return rows[0] || null;
  }
}

module.exports = new FoodRepository();
