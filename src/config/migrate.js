const pool = require('./database');

async function runMigrations() {
  try {
    // 1. Table verification for Better Auth / OTP
    await pool.query(`
      CREATE TABLE IF NOT EXISTS verification (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        identifier VARCHAR(255) NOT NULL,
        value VARCHAR(255) NOT NULL,
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        INDEX idx_verification_identifier (identifier)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 2. Table custom_meals
    await pool.query(`
      CREATE TABLE IF NOT EXISTS custom_meals (
        id CHAR(36) NOT NULL PRIMARY KEY,
        client_id CHAR(36) NOT NULL,
        daily_log_id CHAR(36) NOT NULL,
        meal_category ENUM('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK') NOT NULL,
        food_name VARCHAR(255) NOT NULL,
        portion_description VARCHAR(255) DEFAULT NULL,
        calories INT NOT NULL DEFAULT 0,
        protein INT NOT NULL DEFAULT 0,
        carbs INT NOT NULL DEFAULT 0,
        fats INT NOT NULL DEFAULT 0,
        logged_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 3. Table trainer_invites
    await pool.query(`
      CREATE TABLE IF NOT EXISTS trainer_invites (
        id CHAR(36) NOT NULL PRIMARY KEY,
        trainer_id CHAR(36) NOT NULL,
        client_email VARCHAR(255) NOT NULL,
        invite_code VARCHAR(32) NOT NULL UNIQUE,
        status ENUM('PENDING', 'ACCEPTED', 'EXPIRED') DEFAULT 'PENDING',
        expires_at TIMESTAMP NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 4. Add macro columns to meal_items if not exists
    const [columns] = await pool.query(`SHOW COLUMNS FROM meal_items LIKE 'protein'`);
    if (columns.length === 0) {
      await pool.query(`
        ALTER TABLE meal_items
        ADD COLUMN protein INT DEFAULT 0 COMMENT 'dalam gram',
        ADD COLUMN carbs INT DEFAULT 0 COMMENT 'dalam gram',
        ADD COLUMN fats INT DEFAULT 0 COMMENT 'dalam gram';
      `);
      console.log('[MIGRATION] Added protein, carbs, fats columns to meal_items');
    }

    console.log('[MIGRATION] Auto-migration completed successfully');
  } catch (err) {
    // If DB is offline (e.g. during offline test), log warning instead of crashing
    console.warn('[MIGRATION] Database migration check skipped or failed:', err.message);
  }
}

module.exports = runMigrations;

