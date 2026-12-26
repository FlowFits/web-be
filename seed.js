/* Seed database fitness_app + dummy data dashboard */
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const mysql = require('mysql2/promise');
require('dotenv').config();

const PASSWORD = 'password123';

async function createSchema(conn) {
  const rawDbName = process.env.DB_NAME || process.env.MYSQLDATABASE || 'fitness_app';
  const dbName = rawDbName.replace(/[^a-zA-Z0-9_]/g, '');
  try {
    await conn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } catch (err) {
    // Pada beberapa managed DB (mis. Railway), database sudah dibuatkan dan user tidak punya privilege CREATE DATABASE
    console.warn(`[seed] Lewati CREATE DATABASE (${err.message})`);
  }
  await conn.query(`USE \`${dbName}\``);

  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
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
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');

  await conn.query(`
    CREATE TABLE users (
      id CHAR(36) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      full_name VARCHAR(255) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('ADMIN','TRAINER','CLIENT') NOT NULL DEFAULT 'CLIENT',
      trainer_code VARCHAR(32) DEFAULT NULL UNIQUE,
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
      client_id CHAR(36) DEFAULT NULL,
      client_email VARCHAR(255) NOT NULL,
      invite_code VARCHAR(32) NOT NULL UNIQUE,
      initiated_by ENUM('TRAINER', 'CLIENT') NOT NULL DEFAULT 'TRAINER',
      status ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED') DEFAULT 'PENDING',
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE SET NULL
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

async function importSqlCatalog(conn, relativePath, label) {
  const fullPath = path.join(__dirname, relativePath);
  if (!fs.existsSync(fullPath)) {
    console.log(`[seed] Lewati ${label}: file tidak ditemukan (${relativePath})`);
    return;
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  const sql = raw.replace(/^\s*USE\s+[^;]+;\s*$/gim, '');
  await conn.query(sql);
  console.log(`[seed] Import ${label} selesai.`);
}

async function seed() {
  const dbName = process.env.DB_NAME || process.env.MYSQLDATABASE || 'fitness_app';
  const root = await mysql.createConnection({
    host: process.env.DB_HOST || process.env.MYSQLHOST || 'localhost',
    port: +(process.env.DB_PORT || process.env.MYSQLPORT || 3306),
    user: process.env.DB_USER || process.env.MYSQLUSER || 'root',
    password: process.env.DB_PASSWORD ?? process.env.MYSQLPASSWORD ?? '',
    multipleStatements: true,
  });
  await createSchema(root);
  await root.changeUser({ database: dbName });
  const conn = root;
  try {
    const passwordHash = await bcrypt.hash(PASSWORD, 10);

    // 1. ADMIN
    const adminId = uuidv4();
    await conn.query(
      `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'ADMIN')`,
      [adminId, 'admin@flowfits.test', 'Admin Studio', passwordHash]
    );

    // 2. TRAINER
    const trainerId = uuidv4();
    await conn.query(
      `INSERT INTO users (id, email, full_name, password_hash, role, trainer_code) VALUES (?, ?, ?, ?, 'TRAINER', ?)`,
      [trainerId, 'trainer@flowfits.test', 'Coach Naufal', passwordHash, 'COACH-NAUFAL']
    );

    // 3. CLIENTS — 6 klien aktif dengan variasi goal, jadwal, dan status kepatuhan (Green / Yellow / Red)
    const clients = [
      {
        name: 'Bima Sakti',
        email: 'bima@flowfits.test',
        age: 25,
        gender: 'MALE',
        weight: 78.5,
        targetWeight: 82.0,
        height: 175,
        goal: 'MUSCLE_GAIN',
        activity: 'ACTIVE',
        exp: 'ADVANCED',
        injuries: '[]',
        allergies: '[]',
        targetRate: 90,
        weightSlope: 0.08,
        workoutDays: ['MONDAY', 'TUESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'],
        calTarget: 2650,
        protTarget: 175,
        carbTarget: 320,
        fatTarget: 75,
        evalMsg: 'Progres progressive overload minggu ini sangat solid! Beban Bench Press dan Squat naik stabil. Pertahankan asupan protein harian di atas 170g.',
        customMeals: [
          { cat: 'SNACK', name: 'Pisang Cavendish + Whey Isolate', portion: '1 buah + 1 scoop', cal: 240, p: 28, c: 30, f: 2, isSub: false },
        ],
        hasDraftNextWeek: true,
      },
      {
        name: 'Laras Maharani',
        email: 'laras@flowfits.test',
        age: 27,
        gender: 'FEMALE',
        weight: 55.2,
        targetWeight: 54.0,
        height: 162,
        goal: 'MAINTENANCE',
        activity: 'MODERATE',
        exp: 'INTERMEDIATE',
        injuries: '[]',
        allergies: '["Kacang"]',
        targetRate: 95,
        weightSlope: -0.04,
        workoutDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY', 'SATURDAY'],
        calTarget: 1850,
        protTarget: 120,
        carbTarget: 210,
        fatTarget: 58,
        evalMsg: 'Konsistensi luar biasa di 95%! Pola makan dan jadwal latihan sangat terjaga. Minggu depan kita tambahkan variasi core stability.',
        customMeals: [
          { cat: 'LUNCH', name: 'Gado-Gado Telur (Tanpa Kacang)', portion: '1 porsi sedang', cal: 380, p: 22, c: 42, f: 14, isSub: true },
        ],
        hasDraftNextWeek: false,
      },
      {
        name: 'Sarah Putri',
        email: 'sarah@flowfits.test',
        age: 32,
        gender: 'FEMALE',
        weight: 66.0,
        targetWeight: 59.0,
        height: 160,
        goal: 'WEIGHT_LOSS',
        activity: 'LIGHT',
        exp: 'BEGINNER',
        injuries: '["Lutut kanan ringan"]',
        allergies: '["Seafood"]',
        targetRate: 84,
        weightSlope: -0.14,
        workoutDays: ['MONDAY', 'WEDNESDAY', 'FRIDAY'],
        calTarget: 1550,
        protTarget: 115,
        carbTarget: 165,
        fatTarget: 48,
        evalMsg: 'Awal yang bagus, Sarah! Berat badan turun konsisten tanpa gerakan high-impact di lutut. Teruskan target langkah harian di atas 8.000.',
        customMeals: [
          { cat: 'DINNER', name: 'Soto Ayam Bening Tanpa Santan', portion: '1 mangkuk sedang', cal: 320, p: 28, c: 32, f: 8, isSub: true },
        ],
        hasDraftNextWeek: false,
      },
      {
        name: 'Tren Rukmana',
        email: 'tren@flowfits.test',
        age: 30,
        gender: 'MALE',
        weight: 92.3,
        targetWeight: 82.0,
        height: 175,
        goal: 'WEIGHT_LOSS',
        activity: 'MODERATE',
        exp: 'INTERMEDIATE',
        injuries: '["Lower back kaku"]',
        allergies: '[]',
        targetRate: 64,
        weightSlope: -0.11,
        workoutDays: ['MONDAY', 'TUESDAY', 'THURSDAY', 'SATURDAY'],
        calTarget: 2050,
        protTarget: 155,
        carbTarget: 215,
        fatTarget: 62,
        evalMsg: 'Latihan sudah cukup baik, namun ada beberapa jadwal makan malam yang terlewat catatannya. Minggu depan kita sederhanakan menu makan malam.',
        customMeals: [
          { cat: 'LUNCH', name: 'Nasi Padang Ayam Bakar + Lalapan', portion: '1 porsi sedang', cal: 620, p: 42, c: 68, f: 18, isSub: true },
        ],
        hasDraftNextWeek: true,
      },
      {
        name: 'Raka Wijaya',
        email: 'raka@flowfits.test',
        age: 24,
        gender: 'MALE',
        weight: 71.0,
        targetWeight: 70.0,
        height: 174,
        goal: 'RECOMPOSITION',
        activity: 'MODERATE',
        exp: 'INTERMEDIATE',
        injuries: '[]',
        allergies: '["Susu sapi"]',
        targetRate: 72,
        weightSlope: -0.03,
        workoutDays: ['TUESDAY', 'THURSDAY', 'SATURDAY', 'SUNDAY'],
        calTarget: 2150,
        protTarget: 160,
        carbTarget: 240,
        fatTarget: 62,
        evalMsg: 'Komposisi latihan sudah bagus, fokuskan kecukupan protein nabati dan ayam di hari latihan agar massa otot tetap naik.',
        customMeals: [
          { cat: 'DINNER', name: 'Sate Ayam Madura (10 tusuk, bumbu pisah)', portion: '1 porsi', cal: 460, p: 44, c: 28, f: 18, isSub: true },
        ],
        hasDraftNextWeek: false,
      },
      {
        name: 'Dimas Pratama',
        email: 'dimas@flowfits.test',
        age: 29,
        gender: 'MALE',
        weight: 86.5,
        targetWeight: 78.0,
        height: 173,
        goal: 'ENDURANCE',
        activity: 'LIGHT',
        exp: 'BEGINNER',
        injuries: '[]',
        allergies: '[]',
        targetRate: 38,
        weightSlope: 0.05,
        workoutDays: ['MONDAY', 'WEDNESDAY', 'SATURDAY'],
        calTarget: 1950,
        protTarget: 140,
        carbTarget: 225,
        fatTarget: 55,
        evalMsg: 'Minggu ini baru 38% target tercapai karena jadwal lembur. Ayo mulai lagi perlahan dari 20 menit sesi ringan dan jalan santai 6.500 langkah.',
        customMeals: [
          { cat: 'SNACK', name: 'Kopi Susu Gula Aren (Less Sugar)', portion: '1 gelas', cal: 190, p: 5, c: 26, f: 7, isSub: false },
        ],
        hasDraftNextWeek: false,
      },
    ];

    const days = 7;
    const historyDays = 14;
    const workoutsPerDay = ['Upper Body Push', 'Lower Body', 'Upper Body Pull', 'Full Body', 'Push + Core', 'Leg Day', 'Active Recovery'];
    const daysEnum = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
    const exerciseBank = [
      [
        { name: 'Barbell Bench Press', sets: 4, reps: 8, w: 60 },
        { name: 'Incline Dumbbell Press', sets: 3, reps: 10, w: 20 },
        { name: 'Cable Rope Push-Down', sets: 3, reps: 12, w: 18 },
      ],
      [
        { name: 'Barbell Back Squat', sets: 4, reps: 6, w: 80 },
        { name: 'Romanian Deadlift', sets: 3, reps: 10, w: 50 },
        { name: 'Walking Dumbbell Lunge', sets: 3, reps: 12, w: 12 },
      ],
      [
        { name: 'Pull Up', sets: 3, reps: 10, w: 0 },
        { name: 'Seated Cable Row', sets: 4, reps: 10, w: 45 },
        { name: 'Dumbbell Hammer Curl', sets: 3, reps: 12, w: 12 },
      ],
    ];

    for (let ci = 0; ci < clients.length; ci++) {
      const c = clients[ci];
      const clientId = uuidv4();
      const bmi = Number((c.weight / Math.pow(c.height / 100, 2)).toFixed(1));

      await conn.query(
        `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'CLIENT')`,
        [clientId, c.email, c.name, passwordHash]
      );

      await conn.query(
        `INSERT INTO trainer_clients (id, trainer_id, client_id, is_active) VALUES (?, ?, ?, true)`,
        [uuidv4(), trainerId, clientId]
      );

      await conn.query(
        `INSERT INTO health_profiles (id, user_id, current_weight, target_weight_kg, height, age, gender, goal, activity_level, experience_level, injuries, allergies, bmi)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          uuidv4(),
          clientId,
          c.weight,
          c.targetWeight,
          c.height,
          c.age,
          c.gender,
          c.goal,
          c.activity,
          c.exp,
          c.injuries,
          c.allergies,
          bmi,
        ]
      );

      await conn.query(
        `INSERT INTO client_preferences
          (user_id, dietary_pattern, halal_required, budget_level, meal_frequency, equipment_access, workout_frequency, session_duration, preferred_workout_time, workout_days)
         VALUES (?, 'OMNIVORE', true, 'MEDIUM', '3x Makan', 'FULL_GYM', ?, '45 Menit', 'EVENING', ?)`,
        [clientId, `${c.workoutDays.length} Hari / Minggu`, JSON.stringify(c.workoutDays)]
      );

      // Weekly plan minggu ini (Published)
      const weeklyPlanId = uuidv4();
      const start = dateOffset(6);
      const end = dateOffset(0);
      await conn.query(
        `INSERT INTO weekly_plans
          (id, client_id, trainer_id, week_number, start_date, end_date, status,
           review_state, publish_at, published_at, edit_locked_at,
           current_version, published_version, published_by, eval_message)
         VALUES (?, ?, ?, 1, ?, ?, 'APPROVED', 'AUTO_WEEK1', NOW(), NOW(), NULL, 1, 1, ?, ?)`,
        [weeklyPlanId, clientId, trainerId, start, end, trainerId, c.evalMsg]
      );

      // Workout plan + items
      const workoutItemIds = [];
      for (let d = 0; d < days; d++) {
        const wpId = uuidv4();
        const day = daysEnum[d % 7];
        await conn.query(
          `INSERT INTO workout_plans (id, weekly_plan_id, day, title) VALUES (?, ?, ?, ?)`,
          [wpId, weeklyPlanId, day, `Day ${d + 1} - ${workoutsPerDay[d]}`]
        );
        const exercises = exerciseBank[d % exerciseBank.length];
        for (let e = 0; e < exercises.length; e++) {
          const itemId = uuidv4();
          await conn.query(
            `INSERT INTO workout_items (id, workout_plan_id, exercise_name, sets, reps, recommended_weight, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [itemId, wpId, exercises[e].name, exercises[e].sets, exercises[e].reps, exercises[e].w, e]
          );
          workoutItemIds.push(itemId);
        }
      }

      // Meal plan + items
      const mealItemIds = [];
      for (let d = 0; d < days; d++) {
        const mpId = uuidv4();
        const day = daysEnum[d % 7];
        await conn.query(
          `INSERT INTO meal_plans (id, weekly_plan_id, day, target_calories, target_protein, target_carbs, target_fats) VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [mpId, weeklyPlanId, day, c.calTarget, c.protTarget, c.carbTarget, c.fatTarget]
        );
        const meals = [
          { cat: 'BREAKFAST', food: 'Oatmeal + Telur Rebus & Buah', portion: '80g oat + 2 telur', cal: Math.round(c.calTarget * 0.28), prot: Math.round(c.protTarget * 0.25), carb: Math.round(c.carbTarget * 0.30), fat: Math.round(c.fatTarget * 0.25) },
          { cat: 'LUNCH', food: 'Dada Ayam Panggang + Nasi Merah + Sayur', portion: '180g ayam + 150g nasi', cal: Math.round(c.calTarget * 0.40), prot: Math.round(c.protTarget * 0.42), carb: Math.round(c.carbTarget * 0.42), fat: Math.round(c.fatTarget * 0.35) },
          { cat: 'DINNER', food: 'Ikan Salmon / Tuna + Tumis Brokoli', portion: '150g ikan + sayur', cal: Math.round(c.calTarget * 0.32), prot: Math.round(c.protTarget * 0.33), carb: Math.round(c.carbTarget * 0.28), fat: Math.round(c.fatTarget * 0.40) },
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

      // 14 hari daily_logs (7 hari sebelumnya untuk tren grafik, 7 hari terakhir + workout/meal completion)
      const totalWorkoutSlots = workoutItemIds.length;
      const totalMealSlots = mealItemIds.length;
      const totalSlots = totalWorkoutSlots + totalMealSlots;
      const totalCompleted = Math.round((c.targetRate / 100) * totalSlots);
      const workoutCompletedTarget = Math.round((totalWorkoutSlots / totalSlots) * totalCompleted);
      const mealCompletedTarget = totalCompleted - workoutCompletedTarget;
      const workoutDoneSet = pickCompletedSet(totalWorkoutSlots, workoutCompletedTarget);
      const mealDoneSet = pickCompletedSet(totalMealSlots, mealCompletedTarget);

      let wIdx = 0;
      let mIdx = 0;
      let totalStepsWeek = 0;
      let totalStepTargetWeek = 0;
      let todayLogId = null;

      for (let d = 0; d < historyDays; d++) {
        const dailyLogId = uuidv4();
        const daysAgo = historyDays - 1 - d;
        const logDate = dateOffset(daysAgo);
        const weight = Number((c.weight - (historyDays - 1 - d) * c.weightSlope).toFixed(2));
        const baseStepActual = c.targetRate >= 80 ? 8400 : c.targetRate >= 55 ? 6900 : 4800;
        const steps = baseStepActual + ((d * 317 + ci * 211) % 1600);

        await conn.query(
          `INSERT INTO daily_logs (id, client_id, log_date, logged_weight, step_count) VALUES (?, ?, ?, ?, ?)`,
          [dailyLogId, clientId, logDate, weight, steps]
        );

        if (daysAgo === 0) todayLogId = dailyLogId;

        // 7 hari terakhir: isi daily_workout_logs, daily_meal_logs, dan daily_step_targets
        if (daysAgo < days) {
          const dayIdx = days - 1 - daysAgo;
          totalStepsWeek += steps;

          for (let k = 0; k < 3 && wIdx < totalWorkoutSlots; k++, wIdx++) {
            const done = workoutDoneSet.has(wIdx);
            await conn.query(
              `INSERT INTO daily_workout_logs (id, daily_log_id, workout_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)`,
              [uuidv4(), dailyLogId, workoutItemIds[wIdx], done, done ? new Date() : null]
            );
          }

          for (let k = 0; k < 3 && mIdx < totalMealSlots; k++, mIdx++) {
            const done = mealDoneSet.has(mIdx);
            await conn.query(
              `INSERT INTO daily_meal_logs (id, daily_log_id, meal_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)`,
              [uuidv4(), dailyLogId, mealItemIds[mIdx], done, done ? new Date() : null]
            );
          }

          const baseSteps = bmi < 18.5 ? 7000 : bmi < 25 ? 8500 : bmi < 30 ? 9500 : 10000;
          const goalAdjust =
            c.goal === 'WEIGHT_LOSS' ? 1000 :
            c.goal === 'MUSCLE_GAIN' ? 500 :
            c.goal === 'RECOMPOSITION' ? 750 :
            c.goal === 'ENDURANCE' ? 1500 : 0;
          const dayTitle = workoutsPerDay[dayIdx];
          const dayFactor = /leg|lower/i.test(dayTitle) ? 0.9
            : /cardio|endurance|recovery/i.test(dayTitle) ? 1.2
            : 1;
          const rawTarget = Math.round((baseSteps + goalAdjust + 500) * dayFactor);
          const targetSteps = Math.min(15000, Math.max(4000, Math.round(rawTarget / 500) * 500));
          totalStepTargetWeek += targetSteps;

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

      // Custom meals untuk hari ini
      if (todayLogId && c.customMeals?.length) {
        for (const cm of c.customMeals) {
          await conn.query(
            `INSERT INTO custom_meals
              (id, client_id, daily_log_id, meal_category, source, is_substitute, food_name, portion_description, calories, protein, carbs, fats)
             VALUES (?, ?, ?, ?, 'ai', ?, ?, ?, ?, ?, ?, ?)`,
            [uuidv4(), clientId, todayLogId, cm.cat, cm.isSub, cm.name, cm.portion, cm.cal, cm.p, cm.c, cm.f]
          );
        }
      }

      // Weekly Report untuk Week 1
      const wPct = Number(((workoutCompletedTarget / totalWorkoutSlots) * 100).toFixed(2));
      const mPct = Number(((mealCompletedTarget / totalMealSlots) * 100).toFixed(2));
      const sPct = totalStepTargetWeek > 0 ? Number(((totalStepsWeek / totalStepTargetWeek) * 100).toFixed(2)) : 0;
      const score = Number((wPct * 0.6 + mPct * 0.4).toFixed(2));
      const weightStart = Number((c.weight - 6 * c.weightSlope).toFixed(2));
      const weightDelta = Number((c.weight - weightStart).toFixed(2));

      await conn.query(
        `INSERT INTO weekly_reports
          (id, weekly_plan_id, client_id, week_number, period_start, period_end,
           workout_total, workout_completed, workout_percentage,
           meal_total, meal_completed, meal_percentage,
           weight_start, weight_end, weight_delta,
           step_total, step_target_total, step_percentage, step_is_scored,
           compliance_score, score_weights, score_version, is_fully_compliant, is_provisional)
         VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, false, ?, ?, 'v1', ?, false)`,
        [
          uuidv4(), weeklyPlanId, clientId, start, end,
          totalWorkoutSlots, workoutCompletedTarget, wPct,
          totalMealSlots, mealCompletedTarget, mPct,
          weightStart, c.weight, weightDelta,
          totalStepsWeek, totalStepTargetWeek, sPct,
          score, JSON.stringify({ workout: 0.6, meal: 0.4 }), score >= 85,
        ]
      );

      // Optional: Week 2 DRAFT plan menunggu review trainer (meramaikan AI Plan Reviewer & Notifikasi!)
      if (c.hasDraftNextWeek) {
        const nextPlanId = uuidv4();
        const nextStart = dateOffset(-1);
        const nextEnd = dateOffset(-7);
        await conn.query(
          `INSERT INTO weekly_plans
            (id, client_id, trainer_id, week_number, start_date, end_date, status,
             review_state, publish_at, published_at, edit_locked_at,
             current_version, published_version, eval_message)
           VALUES (?, ?, ?, 2, ?, ?, 'DRAFT', 'PENDING_REVIEW', DATE_ADD(NOW(), INTERVAL 2 DAY), NULL, DATE_ADD(NOW(), INTERVAL 3 DAY), 1, 0, ?)`,
          [
            nextPlanId, clientId, trainerId, nextStart, nextEnd,
            `Draf AI Minggu 2 untuk ${c.name}: penyesuaian progresif berdasarkan skor kepatuhan ${score}%.`,
          ]
        );
      }
    }

    // 4. Klien tambahan yang mengirim permintaan koneksi (Two-Way Invite PENDING dari CLIENT)
    const pendingClientId = uuidv4();
    await conn.query(
      `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'CLIENT')`,
      [pendingClientId, 'maya@flowfits.test', 'Maya Kusuma', passwordHash]
    );

    await conn.query(
      `INSERT INTO trainer_invites (id, trainer_id, client_id, client_email, invite_code, initiated_by, status, expires_at)
       VALUES
         (?, ?, ?, 'maya@flowfits.test', 'REQ-MAYA26', 'CLIENT', 'PENDING', DATE_ADD(NOW(), INTERVAL 7 DAY)),
         (?, ?, NULL, 'calon.klien@flowfits.test', 'INV-FLOW01', 'TRAINER', 'PENDING', DATE_ADD(NOW(), INTERVAL 7 DAY)),
         (?, ?, NULL, 'bima@flowfits.test', 'INV-BIMA01', 'TRAINER', 'ACCEPTED', DATE_ADD(NOW(), INTERVAL 7 DAY))`,
      [uuidv4(), trainerId, pendingClientId, uuidv4(), trainerId, uuidv4(), trainerId]
    );

    // 5. Import Katalog Makanan & Katalog Latihan (termasuk 100% deskripsi workout!)
    await importSqlCatalog(conn, 'data/foods/foods_master.sql', 'Katalog Makanan (foods)');
    await importSqlCatalog(conn, 'data/workouts/exercises_master.sql', 'Katalog Latihan (exercises)');

    console.log('Seed selesai!');
    console.log('Admin login  : admin@flowfits.test / password123');
    console.log('Trainer login: trainer@flowfits.test / password123 (Kode Coach: COACH-NAUFAL)');
    console.log('Client login : bima@flowfits.test, laras@flowfits.test, sarah@flowfits.test, tren@flowfits.test, raka@flowfits.test, dimas@flowfits.test / password123');
    const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM users');
    const [[{ f }]] = await conn.query('SELECT COUNT(*) f FROM foods');
    const [[{ e }]] = await conn.query('SELECT COUNT(*) e FROM exercises');
    console.log(`Total users: ${n} | foods: ${f} | exercises: ${e}`);
  } finally {
    await conn.end();
  }
}

seed().catch((err) => {
  console.error('Seed gagal:', err);
  process.exit(1);
});
