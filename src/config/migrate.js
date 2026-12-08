const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const pool = require('./database');

async function columnExists(table, column) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND COLUMN_NAME = ?`,
    [table, column]
  );
  return Number(rows[0].n) > 0;
}

async function indexExists(table, index) {
  const [rows] = await pool.query(
    `SELECT COUNT(*) AS n
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE()
        AND TABLE_NAME = ?
        AND INDEX_NAME = ?`,
    [table, index]
  );
  return Number(rows[0].n) > 0;
}

async function addColumn(table, column, ddl) {
  if (await columnExists(table, column)) return false;
  await pool.query(ddl);
  console.log(`[MIGRATION] Added ${table}.${column}`);
  return true;
}

async function addIndex(table, index, ddl) {
  if (await indexExists(table, index)) return false;
  await pool.query(ddl);
  console.log(`[MIGRATION] Added index ${table}.${index}`);
  return true;
}

async function runMigrations() {
  try {
    // 1. Table verification for Better Auth / OTP
    await pool.query(`
      CREATE TABLE IF NOT EXISTS verification (
        id VARCHAR(36) NOT NULL PRIMARY KEY,
        identifier VARCHAR(255) NOT NULL,
        value VARCHAR(255) NOT NULL,
        type VARCHAR(32) NOT NULL DEFAULT 'forget-password',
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
        source ENUM('manual', 'catalog', 'shared_cache', 'ai', 'heuristic', 'user_history') NOT NULL DEFAULT 'manual',
        food_id VARCHAR(16) NULL,
        estimate_cache_id CHAR(36) NULL,
        is_substitute BOOLEAN NOT NULL DEFAULT FALSE,
        food_name VARCHAR(255) NOT NULL,
        portion_description VARCHAR(255) DEFAULT NULL,
        portion_g NUMERIC(7,2) NULL,
        calories INT NOT NULL DEFAULT 0,
        protein INT NOT NULL DEFAULT 0,
        carbs INT NOT NULL DEFAULT 0,
        fats INT NOT NULL DEFAULT 0,
        logged_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    await addColumn('custom_meals', 'source',
      `ALTER TABLE custom_meals ADD COLUMN source ENUM('manual','catalog','shared_cache','ai','heuristic','user_history') NOT NULL DEFAULT 'manual' AFTER meal_category`);
    await addColumn('custom_meals', 'food_id',
      `ALTER TABLE custom_meals ADD COLUMN food_id VARCHAR(16) NULL AFTER source`);
    await addColumn('custom_meals', 'estimate_cache_id',
      `ALTER TABLE custom_meals ADD COLUMN estimate_cache_id CHAR(36) NULL AFTER food_id`);
    await addColumn('custom_meals', 'is_substitute',
      `ALTER TABLE custom_meals ADD COLUMN is_substitute BOOLEAN NOT NULL DEFAULT FALSE AFTER estimate_cache_id`);
    await addColumn('custom_meals', 'portion_g',
      `ALTER TABLE custom_meals ADD COLUMN portion_g NUMERIC(7,2) NULL AFTER portion_description`);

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

    // 5. Weekly plan publish / review / version metadata
    await addColumn('weekly_plans', 'review_state',
      `ALTER TABLE weekly_plans ADD COLUMN review_state ENUM('PENDING_REVIEW','SCHEDULED','AUTO_WEEK1','AI_PUBLISHED_PENDING_EDIT','TRAINER_APPROVED','TRAINER_EDITED','LOCKED') NOT NULL DEFAULT 'PENDING_REVIEW' AFTER status`);
    await addColumn('weekly_plans', 'review_deadline_at',
      `ALTER TABLE weekly_plans ADD COLUMN review_deadline_at DATETIME NULL AFTER review_state`);
    await addColumn('weekly_plans', 'publish_at',
      `ALTER TABLE weekly_plans ADD COLUMN publish_at DATETIME NULL AFTER review_deadline_at`);
    await addColumn('weekly_plans', 'published_at',
      `ALTER TABLE weekly_plans ADD COLUMN published_at DATETIME NULL AFTER publish_at`);
    await addColumn('weekly_plans', 'edit_locked_at',
      `ALTER TABLE weekly_plans ADD COLUMN edit_locked_at DATETIME NULL AFTER published_at`);
    await addColumn('weekly_plans', 'current_version',
      `ALTER TABLE weekly_plans ADD COLUMN current_version INT NOT NULL DEFAULT 1 AFTER edit_locked_at`);
    await addColumn('weekly_plans', 'published_version',
      `ALTER TABLE weekly_plans ADD COLUMN published_version INT NOT NULL DEFAULT 0 AFTER current_version`);
    await addColumn('weekly_plans', 'published_by',
      `ALTER TABLE weekly_plans ADD COLUMN published_by CHAR(36) NULL AFTER published_version`);
    await addColumn('weekly_plans', 'ai_meta',
      `ALTER TABLE weekly_plans ADD COLUMN ai_meta JSON NULL AFTER published_by`);

    await addIndex('weekly_plans', 'idx_weekly_published',
      `ALTER TABLE weekly_plans ADD INDEX idx_weekly_published (client_id, status, published_at)`);
    await addIndex('weekly_plans', 'idx_weekly_publish_at',
      `ALTER TABLE weekly_plans ADD INDEX idx_weekly_publish_at (publish_at, published_at)`);
    await addIndex('weekly_plans', 'idx_weekly_lock',
      `ALTER TABLE weekly_plans ADD INDEX idx_weekly_lock (edit_locked_at, review_state)`);

    // 6. Item catalog traceability + soft archive
    await addColumn('workout_items', 'exercise_id',
      `ALTER TABLE workout_items ADD COLUMN exercise_id VARCHAR(16) NULL AFTER workout_plan_id`);
    await addColumn('workout_items', 'rest_seconds',
      `ALTER TABLE workout_items ADD COLUMN rest_seconds INT NULL AFTER reps`);
    await addColumn('workout_items', 'is_active',
      `ALTER TABLE workout_items ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER order_index`);
    await addColumn('workout_items', 'archived_at',
      `ALTER TABLE workout_items ADD COLUMN archived_at DATETIME NULL AFTER is_active`);
    await addColumn('workout_items', 'version_added',
      `ALTER TABLE workout_items ADD COLUMN version_added INT NOT NULL DEFAULT 1 AFTER archived_at`);
    await addIndex('workout_items', 'idx_workout_items_active',
      `ALTER TABLE workout_items ADD INDEX idx_workout_items_active (workout_plan_id, is_active)`);
    await addIndex('workout_items', 'idx_workout_items_exercise',
      `ALTER TABLE workout_items ADD INDEX idx_workout_items_exercise (exercise_id)`);

    await addColumn('meal_items', 'food_id',
      `ALTER TABLE meal_items ADD COLUMN food_id VARCHAR(16) NULL AFTER meal_plan_id`);
    await addColumn('meal_items', 'portion_g',
      `ALTER TABLE meal_items ADD COLUMN portion_g NUMERIC(7,2) NULL AFTER portion_description`);
    await addColumn('meal_items', 'is_active',
      `ALTER TABLE meal_items ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER fats`);
    await addColumn('meal_items', 'archived_at',
      `ALTER TABLE meal_items ADD COLUMN archived_at DATETIME NULL AFTER is_active`);
    await addColumn('meal_items', 'version_added',
      `ALTER TABLE meal_items ADD COLUMN version_added INT NOT NULL DEFAULT 1 AFTER archived_at`);
    await addIndex('meal_items', 'idx_meal_items_active',
      `ALTER TABLE meal_items ADD INDEX idx_meal_items_active (meal_plan_id, is_active)`);
    await addIndex('meal_items', 'idx_meal_items_food',
      `ALTER TABLE meal_items ADD INDEX idx_meal_items_food (food_id)`);

    // 7. Step targets
    await pool.query(`
      CREATE TABLE IF NOT EXISTS daily_step_targets (
        id CHAR(36) NOT NULL,
        client_id CHAR(36) NOT NULL,
        weekly_plan_id CHAR(36) NULL,
        target_date DATE NOT NULL,
        target_steps INT NOT NULL,
        base_steps INT NOT NULL,
        bmi_value DECIMAL(4,1) DEFAULT NULL,
        bmi_category ENUM('UNDERWEIGHT','NORMAL','OVERWEIGHT','OBESE') DEFAULT NULL,
        context JSON DEFAULT NULL,
        source ENUM('RULE','TRAINER_OVERRIDE') NOT NULL DEFAULT 'RULE',
        policy_version VARCHAR(16) NOT NULL DEFAULT 'v1',
        reason VARCHAR(255) DEFAULT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_step_target_client_date (client_id, target_date),
        KEY idx_step_target_plan (weekly_plan_id),
        KEY idx_step_target_date (target_date),
        FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE SET NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 8. Weekly reports
    await pool.query(`
      CREATE TABLE IF NOT EXISTS weekly_reports (
        id CHAR(36) NOT NULL,
        weekly_plan_id CHAR(36) NULL,
        client_id CHAR(36) NOT NULL,
        week_number INT NOT NULL,
        period_start DATE NOT NULL,
        period_end DATE NOT NULL,
        workout_total INT NOT NULL DEFAULT 0,
        workout_completed INT NOT NULL DEFAULT 0,
        workout_percentage DECIMAL(5,2) NOT NULL DEFAULT 0,
        meal_total INT NOT NULL DEFAULT 0,
        meal_completed INT NOT NULL DEFAULT 0,
        meal_percentage DECIMAL(5,2) NOT NULL DEFAULT 0,
        weight_start DECIMAL(5,2) DEFAULT NULL,
        weight_end DECIMAL(5,2) DEFAULT NULL,
        weight_delta DECIMAL(5,2) DEFAULT NULL,
        step_total INT NOT NULL DEFAULT 0,
        step_target_total INT NOT NULL DEFAULT 0,
        step_percentage DECIMAL(5,2) NOT NULL DEFAULT 0,
        step_is_scored BOOLEAN NOT NULL DEFAULT FALSE,
        compliance_score DECIMAL(5,2) DEFAULT NULL,
        score_weights JSON DEFAULT NULL,
        score_version VARCHAR(16) DEFAULT NULL,
        is_fully_compliant BOOLEAN NOT NULL DEFAULT FALSE,
        is_provisional BOOLEAN NOT NULL DEFAULT FALSE,
        report_json JSON DEFAULT NULL,
        generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_weekly_report_period (client_id, week_number, period_start),
        KEY idx_weekly_report_client (client_id, period_start),
        KEY idx_weekly_report_plan (weekly_plan_id),
        FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE SET NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 9. Plan version snapshots
    await pool.query(`
      CREATE TABLE IF NOT EXISTS weekly_plan_versions (
        id CHAR(36) NOT NULL,
        weekly_plan_id CHAR(36) NOT NULL,
        version INT NOT NULL,
        snapshot JSON NOT NULL,
        edited_by CHAR(36) NULL,
        edit_reason VARCHAR(255) NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_weekly_plan_version (weekly_plan_id, version),
        KEY idx_weekly_plan_versions_plan (weekly_plan_id),
        FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE,
        FOREIGN KEY (edited_by) REFERENCES users(id) ON DELETE SET NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 10. AI generation jobs
    await pool.query(`
      CREATE TABLE IF NOT EXISTS ai_generation_jobs (
        id CHAR(36) NOT NULL,
        client_id CHAR(36) NOT NULL,
        requested_by CHAR(36) NOT NULL,
        weekly_plan_id CHAR(36) NULL,
        week_number INT NOT NULL,
        week_start DATE NOT NULL,
        status ENUM('QUEUED','GENERATING','READY','FAILED') NOT NULL DEFAULT 'QUEUED',
        error_message TEXT NULL,
        ai_meta JSON NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        KEY idx_ai_job_client (client_id, created_at),
        KEY idx_ai_job_status (status),
        FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE SET NULL
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 11. Onboarding full & goal matrix columns (2026-11-20 & 2026-11-22)
    try {
      await addColumn('health_profiles', 'bmi',
        `ALTER TABLE health_profiles ADD COLUMN bmi DECIMAL(4,1) NULL AFTER target_date`);
      await pool.query(`
        ALTER TABLE health_profiles
        MODIFY COLUMN goal ENUM('WEIGHT_LOSS','MAINTENANCE','MUSCLE_GAIN','RECOMPOSITION','ENDURANCE') NOT NULL
      `);
      await addColumn('client_preferences', 'workout_frequency',
        `ALTER TABLE client_preferences ADD COLUMN workout_frequency VARCHAR(64) NULL AFTER equipment_access`);
      await addColumn('client_preferences', 'session_duration',
        `ALTER TABLE client_preferences ADD COLUMN session_duration VARCHAR(64) NULL AFTER workout_frequency`);
      await addColumn('client_preferences', 'workout_styles',
        `ALTER TABLE client_preferences ADD COLUMN workout_styles JSON NULL AFTER session_duration`);
      await addColumn('client_preferences', 'meal_frequency',
        `ALTER TABLE client_preferences ADD COLUMN meal_frequency VARCHAR(64) NULL AFTER budget_level`);
      await pool.query(`
        ALTER TABLE client_preferences
        MODIFY COLUMN meal_frequency VARCHAR(64) NULL,
        MODIFY COLUMN workout_frequency VARCHAR(64) NULL,
        MODIFY COLUMN session_duration VARCHAR(64) NULL
      `);
      await addColumn('client_preferences', 'supplements',
        `ALTER TABLE client_preferences ADD COLUMN supplements JSON NULL AFTER meal_frequency`);
      await addColumn('client_preferences', 'workout_days',
        `ALTER TABLE client_preferences ADD COLUMN workout_days JSON NULL AFTER weekly_availability`);
      await addColumn('client_preferences', 'schedule_updated_at',
        `ALTER TABLE client_preferences ADD COLUMN schedule_updated_at DATETIME NULL AFTER workout_days`);
      await addColumn('verification', 'type',
        `ALTER TABLE verification ADD COLUMN type VARCHAR(32) NOT NULL DEFAULT 'forget-password' AFTER value`);
      await pool.query(`
        CREATE OR REPLACE VIEW v_client_personalization AS
        SELECT
          u.id            AS user_id,
          u.full_name,
          hp.goal,
          hp.age,
          hp.gender,
          hp.bmi,
          hp.current_weight,
          hp.height,
          hp.target_weight_kg,
          hp.target_date,
          hp.activity_level,
          hp.experience_level,
          hp.injuries,
          hp.allergies,
          cp.dietary_pattern,
          cp.halal_required,
          cp.food_dislikes,
          cp.food_intolerances,
          cp.budget_level,
          cp.meal_frequency,
          cp.supplements,
          cp.max_cooking_minutes,
          cp.equipment_access,
          cp.workout_frequency,
          cp.session_duration,
          cp.workout_styles,
          cp.preferred_workout_time,
          cp.sleep_time,
          cp.wake_time,
          cp.weekly_availability,
          cp.workout_days,
          cp.schedule_updated_at,
          bm.measured_at   AS last_measured_at,
          bm.weight_kg     AS last_weight_kg,
          bm.body_fat_pct  AS last_body_fat_pct,
          bm.waist_cm      AS last_waist_cm
        FROM users u
        LEFT JOIN health_profiles hp ON hp.user_id = u.id
        LEFT JOIN client_preferences cp ON cp.user_id = u.id
        LEFT JOIN client_body_measurements bm
          ON bm.user_id = u.id
         AND bm.measured_at = (
           SELECT MAX(bm2.measured_at)
             FROM client_body_measurements bm2
            WHERE bm2.user_id = u.id
         )
        WHERE u.role = 'CLIENT'
      `);
    } catch (step11Err) {
      console.warn('[MIGRATION] Step 11 (personalization/view) skipped:', step11Err.message);
    }

    // 12. Shared AI food estimates cache (for custom foods not in master `foods`)
    await pool.query(`
      CREATE TABLE IF NOT EXISTS food_estimates_cache (
        id CHAR(36) NOT NULL,
        normalized_key VARCHAR(255) NOT NULL,
        food_name VARCHAR(255) NOT NULL,
        default_portion_label VARCHAR(120) NOT NULL DEFAULT '1 porsi sedang',
        estimated_grams INT NOT NULL DEFAULT 150,
        calories INT NOT NULL DEFAULT 0,
        protein DECIMAL(6,1) NOT NULL DEFAULT 0,
        carbs DECIMAL(6,1) NOT NULL DEFAULT 0,
        fats DECIMAL(6,1) NOT NULL DEFAULT 0,
        confidence ENUM('high', 'medium', 'low') NOT NULL DEFAULT 'medium',
        source ENUM('ai', 'heuristic') NOT NULL DEFAULT 'ai',
        notes VARCHAR(255) NULL,
        usage_count INT NOT NULL DEFAULT 1,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (id),
        UNIQUE KEY uq_food_estimates_key (normalized_key),
        KEY idx_food_estimates_name (food_name),
        KEY idx_food_estimates_usage (usage_count)
      ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    `);

    // 12. Backfill plan lama yang sudah APPROVED agar tetap terlihat client
    await pool.query(`
      UPDATE weekly_plans
         SET published_at = COALESCE(published_at, updated_at, created_at),
             publish_at   = COALESCE(publish_at, updated_at, created_at),
             published_version = CASE WHEN published_version = 0 THEN current_version ELSE published_version END,
             review_state = CASE
                 WHEN status IN ('APPROVED','OVERRIDDEN') THEN 'AUTO_WEEK1'
                 ELSE review_state
             END
       WHERE status IN ('APPROVED','OVERRIDDEN')
         AND published_at IS NULL
         AND (publish_at IS NULL OR publish_at <= NOW())
    `);

    // 13. Two-way trainer-client consent & personal coach code (PT-XXXXXX)
    await addColumn('users', 'trainer_code',
      `ALTER TABLE users ADD COLUMN trainer_code VARCHAR(32) NULL AFTER role`);
    await addIndex('users', 'uq_users_trainer_code',
      `ALTER TABLE users ADD UNIQUE INDEX uq_users_trainer_code (trainer_code)`);
    await addColumn('trainer_invites', 'initiated_by',
      `ALTER TABLE trainer_invites ADD COLUMN initiated_by ENUM('TRAINER','CLIENT') NOT NULL DEFAULT 'TRAINER' AFTER invite_code`);
    await addColumn('trainer_invites', 'client_id',
      `ALTER TABLE trainer_invites ADD COLUMN client_id CHAR(36) NULL AFTER trainer_id`);
    await pool.query(`
      ALTER TABLE trainer_invites
      MODIFY COLUMN status ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED') DEFAULT 'PENDING'
    `);

    // 14. Role ADMIN (Studio Admin) untuk manajemen daftar pengguna (/users)
    await pool.query(`
      ALTER TABLE users
      MODIFY COLUMN role ENUM('CLIENT', 'TRAINER', 'ADMIN') NOT NULL DEFAULT 'CLIENT'
    `);

    const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
    const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
    if (adminEmail && adminPassword) {
      const [existingAdmin] = await pool.query(
        'SELECT id FROM users WHERE email = ? LIMIT 1',
        [adminEmail]
      );
      if (existingAdmin.length === 0) {
        const hash = await bcrypt.hash(adminPassword, 10);
        await pool.query(
          `INSERT INTO users (id, email, full_name, password_hash, role)
           VALUES (?, ?, ?, ?, 'ADMIN')`,
          [uuidv4(), adminEmail, process.env.ADMIN_NAME || 'Studio Admin', hash]
        );
        console.log(`[MIGRATION] Seeded default ADMIN account: ${adminEmail}`);
      }
    }

    console.log('[MIGRATION] Auto-migration completed successfully');
  } catch (err) {
    // If DB is offline (e.g. during offline test), log warning instead of crashing
    console.warn('[MIGRATION] Database migration check skipped or failed:', err.message);
  }
}

module.exports = runMigrations;
