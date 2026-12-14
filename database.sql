-- MariaDB / MySQL Database Schema for Fitness Application
-- Based on DBML ER Diagram
SET FOREIGN_KEY_CHECKS = 0;

-- Note: Untuk import ke Railway (database default `railway`), jangan paksa USE fitness_app.
-- Untuk lokal (XAMPP), pilih database `fitness_app` terlebih dahulu sebelum import.
-- Note: MariaDB does not support CREATE TYPE AS ENUM (PostgreSQL syntax).
-- ENUMs are defined inline on each column instead.
-- ============================================================
-- TABLES
-- ============================================================
-- users table
CREATE TABLE IF NOT EXISTS users (    id CHAR(36) NOT NULL,        email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('ADMIN', 'TRAINER', 'CLIENT') NOT NULL DEFAULT 'CLIENT',    trainer_code VARCHAR(32) DEFAULT NULL UNIQUE,    avatar_url TEXT,    fcm_token TEXT,    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,    PRIMARY KEY (id)) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- trainer_clients table (many-to-many relationship between trainers and clients)
CREATE TABLE IF NOT EXISTS trainer_clients (    id CHAR(36) NOT NULL,    trainer_id CHAR(36) NOT NULL,    client_id CHAR(36) NOT NULL,    is_active BOOLEAN DEFAULT true,    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,    PRIMARY KEY (id),    FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,    UNIQUE KEY (trainer_id, client_id)) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- health_profiles table
CREATE TABLE IF NOT EXISTS health_profiles (    id CHAR(36) NOT NULL,    user_id CHAR(36) NOT NULL,    current_weight NUMERIC(5,2) NOT NULL COMMENT 'dalam kg',    target_weight_kg NUMERIC(5,2) DEFAULT NULL COMMENT 'target berat, mis. untuk WEIGHT_LOSS',    target_date DATE DEFAULT NULL COMMENT 'target waktu pencapaian',    bmi DECIMAL(4,1) DEFAULT NULL COMMENT 'kg/m2, dipakai AI menentukan intensitas awal',    height NUMERIC(5,2) NOT NULL COMMENT 'dalam cm',    age INT DEFAULT NULL COMMENT 'umur dalam tahun, untuk BMR (Mifflin-St Jeor)',    gender ENUM('MALE', 'FEMALE', 'OTHER') DEFAULT NULL COMMENT 'dipetakan dari form mobile: Male/Female/Others',    goal ENUM('WEIGHT_LOSS', 'MAINTENANCE', 'MUSCLE_GAIN', 'RECOMPOSITION', 'ENDURANCE') NOT NULL,    activity_level ENUM('SEDENTARY', 'LIGHT', 'MODERATE', 'ACTIVE', 'VERY_ACTIVE') DEFAULT NULL COMMENT 'pengali TDEE',    experience_level ENUM('BEGINNER', 'INTERMEDIATE', 'ADVANCED') DEFAULT NULL COMMENT 'menentukan volume & kompleksitas latihan',    injuries TEXT DEFAULT NULL COMMENT 'array cedera, misal: ["Knee Pain"]',    allergies TEXT DEFAULT NULL COMMENT 'array alergi, misal: ["Peanut"]',    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,    PRIMARY KEY (id),    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,    UNIQUE KEY (user_id)) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- weekly_plans table
CREATE TABLE IF NOT EXISTS weekly_plans (
    id CHAR(36) NOT NULL,
    client_id CHAR(36) NOT NULL,
    trainer_id CHAR(36) DEFAULT NULL,
    week_number INT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status ENUM('DRAFT', 'APPROVED', 'OVERRIDDEN') DEFAULT 'DRAFT',
    review_state ENUM('PENDING_REVIEW','SCHEDULED','AUTO_WEEK1','AI_PUBLISHED_PENDING_EDIT','TRAINER_APPROVED','TRAINER_EDITED','LOCKED') NOT NULL DEFAULT 'PENDING_REVIEW',
    review_deadline_at DATETIME NULL,
    publish_at DATETIME NULL COMMENT 'jadwal publish otomatis',
    published_at DATETIME NULL COMMENT 'waktu plan benar-benar terlihat client',
    edit_locked_at DATETIME NULL COMMENT 'batas akhir trainer boleh edit',
    current_version INT NOT NULL DEFAULT 1,
    published_version INT NOT NULL DEFAULT 0,
    published_by CHAR(36) NULL,
    ai_meta JSON NULL,
    ai_raw_response JSON DEFAULT NULL COMMENT 'JSON mentah dari provider AI',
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
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- workout_plans table
CREATE TABLE IF NOT EXISTS workout_plans (    id CHAR(36) NOT NULL,    weekly_plan_id CHAR(36) NOT NULL,    day ENUM('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY') NOT NULL,    title VARCHAR(255) NOT NULL COMMENT 'Contoh: Day 1 - Upper Body Push',    PRIMARY KEY (id),    FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- workout_items table
CREATE TABLE IF NOT EXISTS workout_items (
    id CHAR(36) NOT NULL,
    workout_plan_id CHAR(36) NOT NULL,
    exercise_id VARCHAR(16) DEFAULT NULL COMMENT 'ID katalog exercises',
    exercise_name VARCHAR(255) NOT NULL,
    sets INT NOT NULL,
    reps INT NOT NULL,
    rest_seconds INT DEFAULT NULL,
    recommended_weight NUMERIC(5,2) DEFAULT NULL COMMENT 'dalam kg',
    notes TEXT DEFAULT NULL,
    order_index INT DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    archived_at DATETIME DEFAULT NULL,
    version_added INT NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    KEY idx_workout_items_active (workout_plan_id, is_active),
    KEY idx_workout_items_exercise (exercise_id),
    FOREIGN KEY (workout_plan_id) REFERENCES workout_plans(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- meal_plans table
CREATE TABLE IF NOT EXISTS meal_plans (    id CHAR(36) NOT NULL,    weekly_plan_id CHAR(36) NOT NULL,    day ENUM('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY') NOT NULL,    target_calories INT NOT NULL,    target_protein INT NOT NULL COMMENT 'dalam gram',    target_carbs INT NOT NULL COMMENT 'dalam gram',    target_fats INT NOT NULL COMMENT 'dalam gram',    PRIMARY KEY (id),    FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- meal_items table
CREATE TABLE IF NOT EXISTS meal_items (
    id CHAR(36) NOT NULL,
    meal_plan_id CHAR(36) NOT NULL,
    food_id VARCHAR(16) DEFAULT NULL COMMENT 'ID katalog foods',
    meal_category ENUM('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK') NOT NULL,
    food_name VARCHAR(255) NOT NULL,
    portion_description VARCHAR(255) DEFAULT NULL COMMENT 'Contoh: 200gr Dada Ayam',
    portion_g NUMERIC(7,2) DEFAULT NULL COMMENT 'porsi dalam gram',
    calories INT DEFAULT 0,
    protein INT DEFAULT 0 COMMENT 'dalam gram',
    carbs INT DEFAULT 0 COMMENT 'dalam gram',
    fats INT DEFAULT 0 COMMENT 'dalam gram',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    archived_at DATETIME DEFAULT NULL,
    version_added INT NOT NULL DEFAULT 1,
    PRIMARY KEY (id),
    KEY idx_meal_items_active (meal_plan_id, is_active),
    KEY idx_meal_items_food (food_id),
    FOREIGN KEY (meal_plan_id) REFERENCES meal_plans(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- daily_logs table
CREATE TABLE IF NOT EXISTS daily_logs (    id CHAR(36) NOT NULL,    client_id CHAR(36) NOT NULL,    log_date DATE NOT NULL,    logged_weight NUMERIC(5,2) DEFAULT NULL,    step_count INT DEFAULT 0,    notes TEXT DEFAULT NULL,    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,    PRIMARY KEY (id),    UNIQUE KEY (client_id, log_date),    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- daily_workout_logs table
CREATE TABLE IF NOT EXISTS daily_workout_logs (    id CHAR(36) NOT NULL,    daily_log_id CHAR(36) NOT NULL,    workout_item_id CHAR(36) NOT NULL,    is_completed BOOLEAN DEFAULT false,    completed_at DATETIME DEFAULT NULL,    PRIMARY KEY (id),    UNIQUE KEY (daily_log_id, workout_item_id),    FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,    FOREIGN KEY (workout_item_id) REFERENCES workout_items(id) ON DELETE CASCADE) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- daily_meal_logs table
CREATE TABLE IF NOT EXISTS daily_meal_logs (    id CHAR(36) NOT NULL,    daily_log_id CHAR(36) NOT NULL,    meal_item_id CHAR(36) NOT NULL,    is_completed BOOLEAN DEFAULT false,    completed_at DATETIME DEFAULT NULL,    PRIMARY KEY (id),    UNIQUE KEY (daily_log_id, meal_item_id),    FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,    FOREIGN KEY (meal_item_id) REFERENCES meal_items(id) ON DELETE CASCADE) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- ============================================================
-- INDEXES & ADDITIONAL CONSTRAINTS
-- ============================================================
-- Additional indexes for performance
CREATE INDEX idx_user_role ON users(role);
CREATE INDEX idx_health_user ON health_profiles(user_id);
CREATE INDEX idx_weekly_client ON weekly_plans(client_id);
CREATE INDEX idx_weekly_trainer ON weekly_plans(trainer_id);
CREATE INDEX idx_meal_weekly ON meal_plans(weekly_plan_id);
CREATE INDEX idx_workout_weekly ON workout_plans(weekly_plan_id);
CREATE INDEX idx_daily_log_client ON daily_logs(client_id);
CREATE INDEX idx_daily_workout_log ON daily_workout_logs(daily_log_id);
CREATE INDEX idx_daily_meal_log ON daily_meal_logs(daily_log_id);
-- Note: UUIDs use CHAR(36) with hyphens format (e.g., "550e8400-e29b-41d4-a716-446655440000")
-- MariaDB 10.7+ supports native UUID type if preferred

-- ============================================================
-- AI WEEKLY PLAN SUPPORT (lihat migrations/2026-11-22_ai_weekly_plan.sql)
-- ============================================================

-- target langkah harian: disimpan per tanggal, bukan satu angka di profil
CREATE TABLE IF NOT EXISTS daily_step_targets (
    id CHAR(36) NOT NULL,
    client_id CHAR(36) NOT NULL,
    weekly_plan_id CHAR(36) NULL,
    target_date DATE NOT NULL,
    target_steps INT NOT NULL,
    base_steps INT NOT NULL,
    bmi_value DECIMAL(4,1) NULL,
    bmi_category ENUM('UNDERWEIGHT','NORMAL','OVERWEIGHT','OBESE') NULL,
    context JSON NULL,
    source ENUM('RULE','TRAINER_OVERRIDE') NOT NULL DEFAULT 'RULE',
    policy_version VARCHAR(16) NOT NULL DEFAULT 'v1',
    reason VARCHAR(255) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_step_target_client_date (client_id, target_date),
    KEY idx_step_target_plan (weekly_plan_id),
    KEY idx_step_target_date (target_date),
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE SET NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- laporan mingguan: snapshot immutable, skor 60% workout + 40% meal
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
    weight_start DECIMAL(5,2) NULL,
    weight_end DECIMAL(5,2) NULL,
    weight_delta DECIMAL(5,2) NULL,
    step_total INT NOT NULL DEFAULT 0,
    step_target_total INT NOT NULL DEFAULT 0,
    step_percentage DECIMAL(5,2) NOT NULL DEFAULT 0,
    step_is_scored BOOLEAN NOT NULL DEFAULT FALSE,
    compliance_score DECIMAL(5,2) NULL,
    score_weights JSON NULL,
    score_version VARCHAR(16) NULL,
    is_fully_compliant BOOLEAN NOT NULL DEFAULT FALSE,
    is_provisional BOOLEAN NOT NULL DEFAULT FALSE,
    report_json JSON NULL,
    generated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY uq_weekly_report_period (client_id, week_number, period_start),
    KEY idx_weekly_report_client (client_id, period_start),
    KEY idx_weekly_report_plan (weekly_plan_id),
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE SET NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- snapshot plan setiap kali trainer mengedit plan yang sudah publish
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

-- job status untuk generate plan AI (bisa 20-60 detik)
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


-- Verification table for Better Auth / OTP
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

-- custom_meals table
CREATE TABLE IF NOT EXISTS custom_meals (
    id CHAR(36) NOT NULL PRIMARY KEY,
    client_id CHAR(36) NOT NULL,
    daily_log_id CHAR(36) NOT NULL,
    meal_category ENUM('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK') NOT NULL,
    source ENUM('manual', 'catalog', 'shared_cache', 'ai', 'heuristic', 'user_history') NOT NULL DEFAULT 'manual',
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
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- trainer_invites table
CREATE TABLE IF NOT EXISTS trainer_invites (
    id CHAR(36) NOT NULL PRIMARY KEY,
    trainer_id CHAR(36) NOT NULL,
    client_id CHAR(36) DEFAULT NULL,
    client_email VARCHAR(255) NOT NULL,
    invite_code VARCHAR(32) NOT NULL UNIQUE,
    initiated_by ENUM('TRAINER', 'CLIENT') NOT NULL DEFAULT 'TRAINER',
    status ENUM('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED') DEFAULT 'PENDING',
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ============================================================
-- Personalization (lihat migrations/2026-11-12_personalization.sql)
-- ============================================================

-- riwayat penyakit / cedera / operasi / obat / alergi (banyak baris per user)
CREATE TABLE IF NOT EXISTS client_health_histories (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    category ENUM('CONDITION', 'INJURY', 'SURGERY', 'MEDICATION', 'ALLERGY', 'FAMILY_HISTORY', 'OTHER') NOT NULL,
    name VARCHAR(255) NOT NULL COMMENT 'mis. "Asma", "Cedera ACL kanan"',
    severity ENUM('MILD', 'MODERATE', 'SEVERE') DEFAULT NULL,
    status ENUM('ACTIVE', 'MANAGED', 'RESOLVED') NOT NULL DEFAULT 'ACTIVE',
    source ENUM('SELF_REPORTED', 'TRAINER', 'MEDICAL_RECORD') NOT NULL DEFAULT 'SELF_REPORTED',
    diagnosed_at DATE DEFAULT NULL,
    resolved_at DATE DEFAULT NULL,
    notes TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    KEY idx_health_history_user (user_id, category),
    KEY idx_health_history_status (user_id, status),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (resolved_at IS NULL OR diagnosed_at IS NULL OR resolved_at >= diagnosed_at)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- riwayat ukuran tubuh (time series, satu baris per user per hari)
CREATE TABLE IF NOT EXISTS client_body_measurements (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    measured_at DATE NOT NULL,
    weight_kg NUMERIC(5,2) DEFAULT NULL COMMENT 'kg',
    height_cm NUMERIC(5,2) DEFAULT NULL COMMENT 'cm',
    body_fat_pct NUMERIC(4,1) DEFAULT NULL COMMENT 'persen',
    muscle_mass_kg NUMERIC(5,2) DEFAULT NULL COMMENT 'kg',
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
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (body_fat_pct IS NULL OR (body_fat_pct >= 1 AND body_fat_pct <= 70)),
    CHECK (weight_kg IS NULL OR (weight_kg > 0 AND weight_kg <= 500)),
    CHECK (height_cm IS NULL OR (height_cm > 0 AND height_cm <= 300))
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- preferensi user (1:1) — dipakai untuk filter sebelum retrieval AI
CREATE TABLE IF NOT EXISTS client_preferences (
    user_id CHAR(36) NOT NULL,
    dietary_pattern ENUM('OMNIVORE', 'VEGETARIAN', 'VEGAN', 'PESCATARIAN', 'KETO', 'OTHER') NOT NULL DEFAULT 'OMNIVORE',
    halal_required BOOLEAN NOT NULL DEFAULT FALSE,
    food_dislikes TEXT DEFAULT NULL COMMENT 'JSON array, mis. ["brokoli","jeroan"]',
    food_intolerances TEXT DEFAULT NULL COMMENT 'JSON array, mis. ["laktosa"]',
    budget_level ENUM('LOW', 'MEDIUM', 'HIGH') DEFAULT NULL,
    meal_frequency VARCHAR(64) DEFAULT NULL COMMENT 'mis. 3x Makan + 1 Snack',
    supplements JSON DEFAULT NULL COMMENT 'JSON array suplemen',
    max_cooking_minutes INT DEFAULT NULL COMMENT 'batas waktu masak per sesi',
    equipment_access ENUM('NONE', 'HOME_BASIC', 'HOME_DUMBBELLS', 'FULL_GYM') DEFAULT NULL,
    workout_frequency VARCHAR(64) DEFAULT NULL COMMENT 'mis. 3 Hari / Minggu',
    session_duration VARCHAR(64) DEFAULT NULL COMMENT 'mis. 45 Menit',
    workout_styles JSON DEFAULT NULL COMMENT 'JSON array gaya latihan',
    preferred_workout_time ENUM('MORNING', 'AFTERNOON', 'EVENING', 'NIGHT') DEFAULT NULL,
    sleep_time TIME DEFAULT NULL,
    wake_time TIME DEFAULT NULL,
    weekly_availability JSON DEFAULT NULL COMMENT 'menit tersedia per hari, mis. {"MONDAY":60,"WEDNESDAY":45}',
    workout_days JSON DEFAULT NULL COMMENT 'JSON array hari latihan, mis. ["MONDAY","WEDNESDAY"]',
    schedule_updated_at DATETIME DEFAULT NULL COMMENT 'kapan user terakhir mengubah jadwal latihan',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CHECK (max_cooking_minutes IS NULL OR (max_cooking_minutes >= 0 AND max_cooking_minutes <= 240))
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- view gabungan konteks personalisasi (siap dipakai sebagai konteks RAG)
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
LEFT JOIN health_profiles hp
  ON hp.user_id = u.id
LEFT JOIN client_preferences cp
  ON cp.user_id = u.id
LEFT JOIN client_body_measurements bm
  ON bm.user_id = u.id
 AND bm.measured_at = (
   SELECT MAX(bm2.measured_at)
   FROM client_body_measurements bm2
   WHERE bm2.user_id = u.id
 )
WHERE u.role = 'CLIENT';

-- ============================================================
-- Master data (lihat migrations/2026-11-12_foods_master.sql dan
-- migrations/2026-11-14_exercises_master.sql).
-- Datanya diimport terpisah dari data/foods/foods_master.sql dan
-- data/workouts/exercises_master.sql (REPLACE INTO).
-- ============================================================

-- katalog makanan, SEMUA nilai gizi PER 100 G
CREATE TABLE IF NOT EXISTS foods (
    food_id VARCHAR(16) NOT NULL COMMENT 'ID stabil: IDN-0001 (Indonesia) / MNU-0001 (internasional)',
    food_name VARCHAR(255) NOT NULL,
    menu_type ENUM('INDONESIA', 'INTERNATIONAL') NOT NULL COMMENT 'asal menu, bukan kategori makanan',
    calories_per_100g DECIMAL(7,2) NOT NULL DEFAULT 0 COMMENT 'kkal per 100 g',
    protein_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0 COMMENT 'gram protein per 100 g',
    fat_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0 COMMENT 'gram lemak per 100 g',
    carbs_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0 COMMENT 'gram karbohidrat per 100 g',
    PRIMARY KEY (food_id),
    UNIQUE KEY uq_foods_menu_name (menu_type, food_name),
    KEY idx_foods_name (food_name),
    KEY idx_foods_menu_type (menu_type)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- katalog latihan
CREATE TABLE IF NOT EXISTS exercises (
    exercise_id VARCHAR(16) NOT NULL COMMENT 'ID stabil: EX-0001, EX-0002, ...',
    exercise_name VARCHAR(255) NOT NULL,
    body_part VARCHAR(50) NOT NULL COMMENT 'Abdominals, Chest, Quadriceps, ...',
    equipment VARCHAR(50) NOT NULL COMMENT 'Barbell, Dumbbell, Bodyweight, Cable, ...',
    level ENUM('Beginner', 'Intermediate', 'Expert') NOT NULL,
    exercise_type VARCHAR(50) NOT NULL COMMENT 'Strength, Cardio, Stretching, Plyometrics, ...',
    description TEXT DEFAULT NULL COMMENT 'deskripsi/instruksi; NULL jika sumber tidak punya',
    PRIMARY KEY (exercise_id),
    UNIQUE KEY uq_exercises_name (exercise_name),
    KEY idx_exercises_body (body_part),
    KEY idx_exercises_equipment (equipment),
    KEY idx_exercises_level (level),
    KEY idx_exercises_type (exercise_type)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- cache estimasi makanan custom AI (dibagikan antar user)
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

SET FOREIGN_KEY_CHECKS = 1;
