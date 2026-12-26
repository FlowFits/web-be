const pool = require('../src/config/database');

const FOOD_COLUMNS = `food_id, food_name, menu_type,
  calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g`;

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
      `SELECT ${FOOD_COLUMNS}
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
      `SELECT ${FOOD_COLUMNS}
       FROM foods
       WHERE food_id = ?`,
      [foodId]
    );
    return rows[0] || null;
  }

  async findByMenuAndName(menuType, foodName) {
    const [rows] = await pool.execute(
      `SELECT ${FOOD_COLUMNS}
       FROM foods
       WHERE menu_type = ? AND food_name = ?
       LIMIT 1`,
      [menuType, foodName]
    );
    return rows[0] || null;
  }

  async nextFoodId(menuType) {
    const prefix = menuType === 'INTERNATIONAL' ? 'MNU' : 'IDN';
    const [rows] = await pool.execute(
      `SELECT MAX(CAST(SUBSTRING(food_id, 5) AS UNSIGNED)) AS max_num
         FROM foods
        WHERE food_id LIKE ?`,
      [`${prefix}-%`]
    );
    const nextNumber = Number(rows[0]?.max_num || 0) + 1;
    return `${prefix}-${String(nextNumber).padStart(4, '0')}`;
  }

  async create({
    foodId,
    foodName,
    menuType,
    caloriesPer100g = 0,
    proteinGPer100g = 0,
    fatGPer100g = 0,
    carbsGPer100g = 0,
  }) {
    await pool.execute(
      `INSERT INTO foods
        (food_id, food_name, menu_type,
         calories_per_100g, protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        foodId,
        foodName,
        menuType,
        caloriesPer100g,
        proteinGPer100g,
        fatGPer100g,
        carbsGPer100g,
      ]
    );
    return this.findById(foodId);
  }

  async update(foodId, data = {}) {
    const mapping = {
      foodName: 'food_name',
      menuType: 'menu_type',
      caloriesPer100g: 'calories_per_100g',
      proteinGPer100g: 'protein_g_per_100g',
      fatGPer100g: 'fat_g_per_100g',
      carbsGPer100g: 'carbs_g_per_100g',
    };

    const fields = [];
    const values = [];
    for (const [key, column] of Object.entries(mapping)) {
      if (data[key] !== undefined) {
        fields.push(`${column} = ?`);
        values.push(data[key]);
      }
    }
    if (fields.length === 0) return this.findById(foodId);

    values.push(foodId);
    await pool.execute(`UPDATE foods SET ${fields.join(', ')} WHERE food_id = ?`, values);
    return this.findById(foodId);
  }

  async delete(foodId) {
    await pool.execute('DELETE FROM foods WHERE food_id = ?', [foodId]);
  }
}

module.exports = new FoodRepository();
