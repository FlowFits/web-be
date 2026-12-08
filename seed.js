/* Seed database fitness_app + dummy data dashboard */
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const mysql = require('mysql2/promise');
require('dotenv').config();

const PASSWORD = 'password123';

async function createSchema(conn) {
  const rawDbName = process.env.DB_NAME || 'fitness_app';
  const dbName = rawDbName.replace(/[^a-zA-Z0-9_]/g, '');
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${dbName}\``);

  const tables = [
    `DROP VIEW IF EXISTS v_client_personalization`,
    `DROP TABLE IF EXISTS food_estimates_cache`,
    `DROP TABLE IF EXISTS ai_generation_jobs`,
    `DROP TABLE IF EXISTS weekly_plan_versions`,
    `DROP TABLE IF EXISTS weekly_reports`,
    `DROP TABLE IF EXISTS daily_step_targets`,
    `DROP TABLE IF EXISTS custom_meals`,
    `DROP TABLE IF EXISTS trainer_invites`,
    `DROP TABLE IF EXISTS verification`,
    `DROP TABLE IF EXISTS daily_meal_logs`,
    `DROP TABLE IF EXISTS daily_workout_logs`,
    `DROP TABLE IF EXISTS daily_logs`,
    `DROP TABLE IF EXISTS meal_items`,
    `DROP TABLE IF EXISTS meal_plans`,
    `DROP TABLE IF EXISTS workout_items`,
    `DROP TABLE IF EXISTS workout_plans`,
    `DROP TABLE IF EXISTS weekly_plans`,
    `DROP TABLE IF EXISTS client_preferences`,
    `DROP TABLE IF EXISTS client_body_measurements`,
    `DROP TABLE IF EXISTS client_health_histories`,
    `DROP TABLE IF EXISTS health_profiles`,
    `DROP TABLE IF EXISTS trainer_clients`,
    `DROP TABLE IF EXISTS foods`,
    `DROP TABLE IF EXISTS exercises`,
    `DROP TABLE IF EXISTS users`,
  ];
  for (const sql of tables) await conn.query(sql);

  await conn.query(`
    CREATE TABLE users (
      id CHAR(36) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      full_name VARCHAR(255) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('TRAINER','CLIENT') NOT NULL DEFAULT 'CLIENT',
      avatar_url TEXT,
      fcm_token TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE trainer_clients (
      id CHAR(36) NOT NULL,
      trainer_id CHAR(36) NOT NULL,
      client_id CHAR(36) NOT NULL,
      is_active BOOLEAN DEFAULT true,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY (trainer_id, client_id)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE health_profiles (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      current_weight NUMERIC(5,2) NOT NULL,
      target_weight_kg NUMERIC(5,2) DEFAULT NULL,
      target_date DATE DEFAULT NULL,
      bmi DECIMAL(4,1) DEFAULT NULL,
      height NUMERIC(5,2) NOT NULL,
      age INT DEFAULT NULL,
      gender ENUM('MALE','FEMALE','OTHER') DEFAULT NULL,
      goal ENUM('WEIGHT_LOSS','MAINTENANCE','MUSCLE_GAIN','RECOMPOSITION','ENDURANCE') NOT NULL,
      activity_level ENUM('SEDENTARY','LIGHT','MODERATE','ACTIVE','VERY_ACTIVE') DEFAULT NULL,
      experience_level ENUM('BEGINNER','INTERMEDIATE','ADVANCED') DEFAULT NULL,
      injuries TEXT DEFAULT NULL,
      allergies TEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY (user_id)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE weekly_plans (
      id CHAR(36) NOT NULL,
      client_id CHAR(36) NOT NULL,
      trainer_id CHAR(36) DEFAULT NULL,
      week_number INT NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      status ENUM('DRAFT','APPROVED','OVERRIDDEN') DEFAULT 'DRAFT',
      review_state ENUM('PENDING_REVIEW','SCHEDULED','AUTO_WEEK1','AI_PUBLISHED_PENDING_EDIT','TRAINER_APPROVED','TRAINER_EDITED','LOCKED') NOT NULL DEFAULT 'PENDING_REVIEW',
      review_deadline_at DATETIME NULL,
      publish_at DATETIME NULL,
      published_at DATETIME NULL,
      edit_locked_at DATETIME NULL,
      current_version INT NOT NULL DEFAULT 1,
      published_version INT NOT NULL DEFAULT 0,
      published_by CHAR(36) NULL,
      ai_meta JSON NULL,
      ai_raw_response JSON DEFAULT NULL,
      eval_message TEXT DEFAULT NULL,
      is_read_by_client BOOLEAN DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_weekly_published (client_id, status, published_at),
      KEY idx_weekly_publish_at (publish_at, published_at),
      KEY idx_weekly_lock (edit_locked_at, review_state),
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE workout_plans (
      id CHAR(36) NOT NULL,
      weekly_plan_id CHAR(36) NOT NULL,
      day ENUM('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY') NOT NULL,
      title VARCHAR(255) NOT NULL,
      PRIMARY KEY (id),
      FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE workout_items (
      id CHAR(36) NOT NULL,
      workout_plan_id CHAR(36) NOT NULL,
      exercise_id VARCHAR(16) DEFAULT NULL,
      exercise_name VARCHAR(255) NOT NULL,
      sets INT NOT NULL,
      reps INT NOT NULL,
      rest_seconds INT DEFAULT NULL,
      recommended_weight NUMERIC(5,2) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      order_index INT DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      archived_at DATETIME DEFAULT NULL,
      version_added INT NOT NULL DEFAULT 1,
      PRIMARY KEY (id),
      KEY idx_workout_items_active (workout_plan_id, is_active),
      KEY idx_workout_items_exercise (exercise_id),
      FOREIGN KEY (workout_plan_id) REFERENCES workout_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE meal_plans (
      id CHAR(36) NOT NULL,
      weekly_plan_id CHAR(36) NOT NULL,
      day ENUM('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY') NOT NULL,
      target_calories INT NOT NULL,
      target_protein INT NOT NULL,
      target_carbs INT NOT NULL,
      target_fats INT NOT NULL,
      PRIMARY KEY (id),
      FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE meal_items (
      id CHAR(36) NOT NULL,
      meal_plan_id CHAR(36) NOT NULL,
      food_id VARCHAR(16) DEFAULT NULL,
      meal_category ENUM('BREAKFAST','LUNCH','DINNER','SNACK') NOT NULL,
      food_name VARCHAR(255) NOT NULL,
      portion_description VARCHAR(255) DEFAULT NULL,
      portion_g NUMERIC(7,2) DEFAULT NULL,
      calories INT DEFAULT 0,
      protein INT DEFAULT 0,
      carbs INT DEFAULT 0,
      fats INT DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      archived_at DATETIME DEFAULT NULL,
      version_added INT NOT NULL DEFAULT 1,
      PRIMARY KEY (id),
      KEY idx_meal_items_active (meal_plan_id, is_active),
      KEY idx_meal_items_food (food_id),
      FOREIGN KEY (meal_plan_id) REFERENCES meal_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE verification (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      identifier VARCHAR(255) NOT NULL,
      value VARCHAR(255) NOT NULL,
      type VARCHAR(32) NOT NULL DEFAULT 'forget-password',
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_verification_identifier (identifier)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE trainer_invites (
      id CHAR(36) NOT NULL PRIMARY KEY,
      trainer_id CHAR(36) NOT NULL,
      client_email VARCHAR(255) NOT NULL,
      invite_code VARCHAR(32) NOT NULL UNIQUE,
      status ENUM('PENDING', 'ACCEPTED', 'EXPIRED') DEFAULT 'PENDING',
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE daily_logs (
      id CHAR(36) NOT NULL,
      client_id CHAR(36) NOT NULL,
      log_date DATE NOT NULL,
      logged_weight NUMERIC(5,2) DEFAULT NULL,
      step_count INT DEFAULT 0,
      notes TEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY (client_id, log_date),
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE daily_workout_logs (
      id CHAR(36) NOT NULL,
      daily_log_id CHAR(36) NOT NULL,
      workout_item_id CHAR(36) NOT NULL,
      is_completed BOOLEAN DEFAULT false,
      completed_at DATETIME DEFAULT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY (daily_log_id, workout_item_id),
      FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,
      FOREIGN KEY (workout_item_id) REFERENCES workout_items(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE daily_meal_logs (
      id CHAR(36) NOT NULL,
      daily_log_id CHAR(36) NOT NULL,
      meal_item_id CHAR(36) NOT NULL,
      is_completed BOOLEAN DEFAULT false,
      completed_at DATETIME DEFAULT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY (daily_log_id, meal_item_id),
      FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,
      FOREIGN KEY (meal_item_id) REFERENCES meal_items(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  // custom_meals butuh daily_logs, jadi dibuat setelah daily_logs.
  await conn.query(`
    CREATE TABLE custom_meals (
      id CHAR(36) NOT NULL PRIMARY KEY,
      client_id CHAR(36) NOT NULL,
      daily_log_id CHAR(36) NOT NULL,
      meal_category ENUM('BREAKFAST','LUNCH','DINNER','SNACK') NOT NULL,
      source ENUM('manual','catalog','shared_cache','ai','heuristic','user_history') NOT NULL DEFAULT 'manual',
      food_id VARCHAR(16) DEFAULT NULL,
      estimate_cache_id CHAR(36) DEFAULT NULL,
      is_substitute BOOLEAN NOT NULL DEFAULT FALSE,
      food_name VARCHAR(255) NOT NULL,
      portion_description VARCHAR(255) DEFAULT NULL,
      portion_g NUMERIC(7,2) DEFAULT NULL,
      calories INT NOT NULL DEFAULT 0,
      protein INT NOT NULL DEFAULT 0,
      carbs INT NOT NULL DEFAULT 0,
      fats INT NOT NULL DEFAULT 0,
      logged_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  // ------------------------------------------------------------------
  // AI weekly plan support (lihat migrations/2026-11-22_ai_weekly_plan.sql)
  // ------------------------------------------------------------------
  await conn.query(`
    CREATE TABLE daily_step_targets (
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
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE weekly_reports (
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
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE weekly_plan_versions (
      id CHAR(36) NOT NULL,
      weekly_plan_id CHAR(36) NOT NULL,
      version INT NOT NULL,
      snapshot JSON NOT NULL,
      edited_by CHAR(36) DEFAULT NULL,
      edit_reason VARCHAR(255) DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_weekly_plan_version (weekly_plan_id, version),
      KEY idx_weekly_plan_versions_plan (weekly_plan_id),
      FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE,
      FOREIGN KEY (edited_by) REFERENCES users(id) ON DELETE SET NULL
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE ai_generation_jobs (
      id CHAR(36) NOT NULL,
      client_id CHAR(36) NOT NULL,
      requested_by CHAR(36) NOT NULL,
      weekly_plan_id CHAR(36) DEFAULT NULL,
      week_number INT NOT NULL,
      week_start DATE NOT NULL,
      status ENUM('QUEUED','GENERATING','READY','FAILED') NOT NULL DEFAULT 'QUEUED',
      error_message TEXT DEFAULT NULL,
      ai_meta JSON DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_ai_job_client (client_id, created_at),
      KEY idx_ai_job_status (status),
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE SET NULL
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  // ------------------------------------------------------------------
  // Personalization schema (lihat migrations/2026-11-12_personalization.sql)
  // ------------------------------------------------------------------
  await conn.query(`
    CREATE TABLE client_health_histories (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      category ENUM('CONDITION','INJURY','SURGERY','MEDICATION','ALLERGY','FAMILY_HISTORY','OTHER') NOT NULL,
      name VARCHAR(255) NOT NULL,
      severity ENUM('MILD','MODERATE','SEVERE') DEFAULT NULL,
      status ENUM('ACTIVE','MANAGED','RESOLVED') NOT NULL DEFAULT 'ACTIVE',
      source ENUM('SELF_REPORTED','TRAINER','MEDICAL_RECORD') NOT NULL DEFAULT 'SELF_REPORTED',
      diagnosed_at DATE DEFAULT NULL,
      resolved_at DATE DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_health_history_user (user_id, category),
      KEY idx_health_history_status (user_id, status),
      CONSTRAINT fk_health_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT chk_health_history_dates
        CHECK (resolved_at IS NULL OR diagnosed_at IS NULL OR resolved_at >= diagnosed_at)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE client_body_measurements (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      measured_at DATE NOT NULL,
      weight_kg NUMERIC(5,2) DEFAULT NULL,
      height_cm NUMERIC(5,2) DEFAULT NULL,
      body_fat_pct NUMERIC(4,1) DEFAULT NULL,
      muscle_mass_kg NUMERIC(5,2) DEFAULT NULL,
      waist_cm NUMERIC(5,2) DEFAULT NULL,
      chest_cm NUMERIC(5,2) DEFAULT NULL,
      hip_cm NUMERIC(5,2) DEFAULT NULL,
      arm_cm NUMERIC(5,2) DEFAULT NULL,
      thigh_cm NUMERIC(5,2) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_body_measurement_day (user_id, measured_at),
      KEY idx_body_measurement_user (user_id, measured_at),
      CONSTRAINT fk_body_measurement_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT chk_body_fat_pct CHECK (body_fat_pct IS NULL OR (body_fat_pct >= 1 AND body_fat_pct <= 70)),
      CONSTRAINT chk_body_weight CHECK (weight_kg IS NULL OR (weight_kg > 0 AND weight_kg <= 500)),
      CONSTRAINT chk_body_height CHECK (height_cm IS NULL OR (height_cm > 0 AND height_cm <= 300))
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE client_preferences (
      user_id CHAR(36) NOT NULL,
      dietary_pattern ENUM('OMNIVORE','VEGETARIAN','VEGAN','PESCATARIAN','KETO','OTHER') NOT NULL DEFAULT 'OMNIVORE',
      halal_required BOOLEAN NOT NULL DEFAULT FALSE,
      food_dislikes TEXT DEFAULT NULL,
      food_intolerances TEXT DEFAULT NULL,
      budget_level ENUM('LOW','MEDIUM','HIGH') DEFAULT NULL,
      meal_frequency VARCHAR(64) DEFAULT NULL,
      supplements JSON DEFAULT NULL,
      max_cooking_minutes INT DEFAULT NULL,
      equipment_access ENUM('NONE','HOME_BASIC','HOME_DUMBBELLS','FULL_GYM') DEFAULT NULL,
      workout_frequency VARCHAR(64) DEFAULT NULL,
      session_duration VARCHAR(64) DEFAULT NULL,
      workout_styles JSON DEFAULT NULL,
      preferred_workout_time ENUM('MORNING','AFTERNOON','EVENING','NIGHT') DEFAULT NULL,
      sleep_time TIME DEFAULT NULL,
      wake_time TIME DEFAULT NULL,
      weekly_availability JSON DEFAULT NULL,
      workout_days JSON DEFAULT NULL,
      schedule_updated_at DATETIME DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id),
      CONSTRAINT fk_client_prefs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      CONSTRAINT chk_cooking_minutes
        CHECK (max_cooking_minutes IS NULL OR (max_cooking_minutes >= 0 AND max_cooking_minutes <= 240))
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  // ------------------------------------------------------------------
  // Master data (lihat migrations/2026-11-12_foods_master.sql dan
  // migrations/2026-11-14_exercises_master.sql). Isi datanya diimpor
  // terpisah dari data/foods/foods_master.sql dan data/workouts/exercises_master.sql.
  // ------------------------------------------------------------------
  await conn.query(`
    CREATE TABLE foods (
      food_id VARCHAR(16) NOT NULL,
      food_name VARCHAR(255) NOT NULL,
      menu_type ENUM('INDONESIA','INTERNATIONAL') NOT NULL,
      calories_per_100g DECIMAL(7,2) NOT NULL DEFAULT 0,
      protein_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0,
      fat_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0,
      carbs_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0,
      PRIMARY KEY (food_id),
      UNIQUE KEY uq_foods_menu_name (menu_type, food_name),
      KEY idx_foods_name (food_name)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE exercises (
      exercise_id VARCHAR(16) NOT NULL,
      exercise_name VARCHAR(255) NOT NULL,
      body_part VARCHAR(50) NOT NULL,
      equipment VARCHAR(50) NOT NULL,
      level ENUM('Beginner','Intermediate','Expert') NOT NULL,
      exercise_type VARCHAR(50) NOT NULL,
      description TEXT DEFAULT NULL,
      PRIMARY KEY (exercise_id),
      UNIQUE KEY uq_exercises_name (exercise_name),
      KEY idx_exercises_body (body_part),
      KEY idx_exercises_equipment (equipment),
      KEY idx_exercises_level (level),
      KEY idx_exercises_type (exercise_type)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE VIEW v_client_personalization AS
    SELECT
      u.id AS user_id,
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
      bm.measured_at AS last_measured_at,
      bm.weight_kg AS last_weight_kg,
      bm.body_fat_pct AS last_body_fat_pct,
      bm.waist_cm AS last_waist_cm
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

  await conn.query(`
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
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);
}

function dateOffset(daysAgo) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

/* pilih N index completed, sebar merata dari 0..total-1 */
function pickCompletedSet(total, completedCount) {
  const set = new Set();
  const n = Math.min(completedCount, total);
  if (n <= 0) return set;
  for (let i = 0; i < n; i++) {
    set.add(Math.round((i * (total - 1)) / Math.max(n - 1, 1)));
  }
  return set;
}

async function seed() {
  const root = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: +(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  });
  await createSchema(root);
  await root.changeUser({ database: process.env.DB_NAME || 'fitness_app' });
  const conn = root;
  try {

    const passwordHash = await bcrypt.hash(PASSWORD, 10);

    // TRAINER
    const trainerId = uuidv4();
    await conn.query(
      `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'TRAINER')`,
      [trainerId, 'trainer@flowfits.test', 'Coach Naufal', passwordHash]
    );

    // CLIENTS — nama sama kayak dummy lama; targetRate dipakai hitung jumlah completed
    const clients = [
      { name: 'Bima Sakti', email: 'bima@flowfits.test', weight: 78.5, height: 172, goal: 'MUSCLE_GAIN', targetRate: 82 },
      { name: 'Tren Rukmana', email: 'tren@flowfits.test', weight: 92.3, height: 175, goal: 'WEIGHT_LOSS', targetRate: 64 },
      { name: 'Laras Maharani', email: 'laras@flowfits.test', weight: 55.2, height: 160, goal: 'MAINTENANCE', targetRate: 96 },
    ];

    const days = 7;
    const workoutsPerDay = ['Upper Body Push', 'Lower Body', 'Upper Body Pull', 'Full Body', 'Push + Core', 'Leg Day', 'Active Recovery'];
    const daysEnum = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

    for (let ci = 0; ci < clients.length; ci++) {
      const c = clients[ci];
      const clientId = uuidv4();

      await conn.query(
        `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'CLIENT')`,
        [clientId, c.email, c.name, passwordHash]
      );

      await conn.query(
        `INSERT INTO trainer_clients (id, trainer_id, client_id, is_active) VALUES (?, ?, ?, true)`,
        [uuidv4(), trainerId, clientId]
      );

      await conn.query(
        `INSERT INTO health_profiles (id, user_id, current_weight, height, age, gender, goal, activity_level, experience_level, injuries, allergies, bmi)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          clientId,
          c.weight,
          c.height,
          28,
          'MALE',
          c.goal,
          'MODERATE',
          'INTERMEDIATE',
          '[]',
          '[]',
          Number((c.weight / Math.pow(c.height / 100, 2)).toFixed(1)),
        ]
      );

      // weekly plan minggu ini
      const weeklyPlanId = uuidv4();
      const start = dateOffset(6); // 6 hari lalu = Senin-ish
      const end = dateOffset(0);
      await conn.query(
        `INSERT INTO weekly_plans
          (id, client_id, trainer_id, week_number, start_date, end_date, status,
           review_state, publish_at, published_at, edit_locked_at,
           current_version, published_version, published_by)
         VALUES (?, ?, ?, 1, ?, ?, 'APPROVED', 'AUTO_WEEK1', NOW(), NOW(), NULL, 1, 1, NULL)`,
        [weeklyPlanId, clientId, trainerId, start, end]
      );

      // workout plan + items
      const workoutItemIds = [];
      for (let d = 0; d < days; d++) {
        const wpId = uuidv4();
        const day = daysEnum[d % 7];
        await conn.query(
          `INSERT INTO workout_plans (id, weekly_plan_id, day, title) VALUES (?, ?, ?, ?)`,
          [wpId, weeklyPlanId, day, `Day ${d + 1} - ${workoutsPerDay[d]}`]
        );
        const exercises = [
          { name: 'Bench Press', sets: 4, reps: 8, w: 60 },
          { name: 'Squat', sets: 4, reps: 6, w: 80 },
          { name: 'Pull Up', sets: 3, reps: 10, w: 0 },
        ];
        for (let e = 0; e < exercises.length; e++) {
          const itemId = uuidv4();
          await conn.query(
            `INSERT INTO workout_items (id, workout_plan_id, exercise_name, sets, reps, recommended_weight, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [itemId, wpId, exercises[e].name, exercises[e].sets, exercises[e].reps, exercises[e].w, e]
          );
          workoutItemIds.push(itemId);
        }
      }

      // meal plan + items
      const mealItemIds = [];
      for (let d = 0; d < days; d++) {
        const mpId = uuidv4();
        const day = daysEnum[d % 7];
        await conn.query(
          `INSERT INTO meal_plans (id, weekly_plan_id, day, target_calories, target_protein, target_carbs, target_fats) VALUES (?, ?, ?, 2200, 150, 250, 70)`,
          [mpId, weeklyPlanId, day]
        );
        const meals = [
          { cat: 'BREAKFAST', food: 'Oatmeal + Whey', portion: '80gr oat', cal: 450, prot: 35, carb: 55, fat: 8 },
          { cat: 'LUNCH', food: 'Dada Ayam + Nasi', portion: '200gr ayam', cal: 650, prot: 50, carb: 80, fat: 12 },
          { cat: 'DINNER', food: 'Salmon + Salad', portion: '150gr salmon', cal: 550, prot: 40, carb: 20, fat: 25 },
        ];
        for (const m of meals) {
          const itemId = uuidv4();
          await conn.query(
            `INSERT INTO meal_items (id, meal_plan_id, meal_category, food_name, portion_description, calories, protein, carbs, fats) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [itemId, mpId, m.cat, m.food, m.portion, m.cal, m.prot, m.carb, m.fat]
          );
          mealItemIds.push(itemId);
        }
      }

      // daily_logs 7 hari + workout/meal logs
      // 7 days × 3 workout items = 21 slots; 7 × 3 meal = 21 slots; total 42
      const totalWorkoutSlots = workoutItemIds.length;
      const totalMealSlots = mealItemIds.length;
      const totalSlots = totalWorkoutSlots + totalMealSlots;
      const totalCompleted = Math.round((c.targetRate / 100) * totalSlots);
      // split completed across workout+meal proportionally
      const workoutCompletedTarget = Math.round((totalWorkoutSlots / totalSlots) * totalCompleted);
      const mealCompletedTarget = totalCompleted - workoutCompletedTarget;
      const workoutDoneSet = pickCompletedSet(totalWorkoutSlots, workoutCompletedTarget);
      const mealDoneSet = pickCompletedSet(totalMealSlots, mealCompletedTarget);

      let wIdx = 0;
      let mIdx = 0;
      for (let d = 0; d < days; d++) {
        const dailyLogId = uuidv4();
        const logDate = dateOffset(days - 1 - d);
        const weight = (c.weight + (d - 3) * 0.15).toFixed(2);
        const steps = 6000 + d * 350 + ci * 400;
        await conn.query(
          `INSERT INTO daily_logs (id, client_id, log_date, logged_weight, step_count) VALUES (?, ?, ?, ?, ?)`,
          [dailyLogId, clientId, logDate, weight, steps]
        );

        // 3 workout items that day
        for (let k = 0; k < 3 && wIdx < totalWorkoutSlots; k++, wIdx++) {
          const done = workoutDoneSet.has(wIdx);
          await conn.query(
            `INSERT INTO daily_workout_logs (id, daily_log_id, workout_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)`,
            [uuidv4(), dailyLogId, workoutItemIds[wIdx], done, done ? new Date() : null]
          );
        }

        // 3 meal items that day
        for (let k = 0; k < 3 && mIdx < totalMealSlots; k++, mIdx++) {
          const done = mealDoneSet.has(mIdx);
          await conn.query(
            `INSERT INTO daily_meal_logs (id, daily_log_id, meal_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)`,
            [uuidv4(), dailyLogId, mealItemIds[mIdx], done, done ? new Date() : null]
          );
        }

        // target langkah harian (deterministik dari BMI + goal + tipe hari)
        const bmi = Number((c.weight / Math.pow(c.height / 100, 2)).toFixed(1));
        const baseSteps = bmi < 18.5 ? 7000 : bmi < 25 ? 8500 : bmi < 30 ? 9500 : 10000;
        const goalAdjust =
          c.goal === 'WEIGHT_LOSS' ? 1000 :
          c.goal === 'MUSCLE_GAIN' ? 500 :
          c.goal === 'RECOMPOSITION' ? 750 :
          c.goal === 'ENDURANCE' ? 1500 : 0;
        const dayTitle = workoutsPerDay[d];
        const dayFactor = /leg|lower/i.test(dayTitle) ? 0.9
          : /cardio|endurance|recovery/i.test(dayTitle) ? 1.2
          : /mobility|stretch|yoga/i.test(dayTitle) ? 0.9
          : 1;
        const rawTarget = Math.round((baseSteps + goalAdjust + 500) * dayFactor);
        const targetSteps = Math.min(15000, Math.max(4000, Math.round(rawTarget / 500) * 500));
        await conn.query(
          `INSERT INTO daily_step_targets
            (id, client_id, weekly_plan_id, target_date, target_steps, base_steps,
             bmi_value, bmi_category, context, source, policy_version, reason)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'RULE', 'v1', ?)`,
          [
            uuidv4(),
            clientId,
            weeklyPlanId,
            logDate,
            targetSteps,
            baseSteps,
            bmi,
            bmi < 18.5 ? 'UNDERWEIGHT' : bmi < 25 ? 'NORMAL' : bmi < 30 ? 'OVERWEIGHT' : 'OBESE',
            JSON.stringify({ goal: c.goal, dayType: dayTitle, factor: dayFactor }),
            `Seed: BMI ${bmi}, goal ${c.goal}, hari ${dayTitle}`,
          ]
        );
      }
    }

    console.log('Seed selesai.');
    console.log('Trainer login: trainer@flowfits.test / password123');
    console.log('Client login : bima@flowfits.test / password123 (dll)');
    const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM users');
    console.log(`Total users: ${n}`);
  } finally {
    await conn.end();
  }
}

seed().catch((err) => {
  console.error('Seed gagal:', err);
  process.exit(1);
});
