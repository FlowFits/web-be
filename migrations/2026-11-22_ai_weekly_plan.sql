-- ============================================================
-- Migration: 2026-11-22_ai_weekly_plan.sql
-- ============================================================
-- Tujuan: mendukung alur AI weekly plan:
--   * minggu 1 langsung publish setelah validasi
--   * minggu 2+ publish Senin 06:00, trainer boleh edit sampai
--     Senin 23:59, lalu sistem mengunci edit
--   * target langkah harian disimpan per tanggal
--   * laporan mingguan immutable + skor 60% workout / 40% meal
--   * edit setelah publish tidak menghapus riwayat user
--     (versi plan + soft archive item)
--
-- Kompatibel MySQL 8.0.30 (Laragon). Tidak memakai
-- `ADD COLUMN IF NOT EXISTS` karena itu sintaks MariaDB.
-- Setiap ALTER dijaga lewat information_schema sehingga aman
-- dijalankan berulang (idempotent).
--
-- Cara menerapkan:
--   mysql -u root fitness_app < migrations/2026-11-22_ai_weekly_plan.sql
--
-- PENTING: sinkronkan juga `database.sql`, `seed.js`, dan
-- `src/config/migrate.js`.
-- ============================================================

DELIMITER $$

DROP PROCEDURE IF EXISTS add_column_if_missing $$
CREATE PROCEDURE add_column_if_missing(
    IN p_table VARCHAR(64),
    IN p_column VARCHAR(64),
    IN p_ddl    VARCHAR(1024)
)
BEGIN
    DECLARE v_count INT;
    SELECT COUNT(*) INTO v_count
      FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = p_table
       AND COLUMN_NAME  = p_column;

    IF v_count = 0 THEN
        SET @ddl = p_ddl;
        PREPARE stmt FROM @ddl;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END $$

DROP PROCEDURE IF EXISTS add_index_if_missing $$
CREATE PROCEDURE add_index_if_missing(
    IN p_table VARCHAR(64),
    IN p_index VARCHAR(64),
    IN p_ddl   VARCHAR(1024)
)
BEGIN
    DECLARE v_count INT;
    SELECT COUNT(*) INTO v_count
      FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME   = p_table
       AND INDEX_NAME   = p_index;

    IF v_count = 0 THEN
        SET @ddl = p_ddl;
        PREPARE stmt FROM @ddl;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END $$

DELIMITER ;

-- ------------------------------------------------------------
-- 1. weekly_plans: publish / review / version metadata
-- ------------------------------------------------------------
CALL add_column_if_missing('weekly_plans', 'review_state',
    'ALTER TABLE weekly_plans ADD COLUMN review_state ENUM(''PENDING_REVIEW'',''SCHEDULED'',''AUTO_WEEK1'',''AI_PUBLISHED_PENDING_EDIT'',''TRAINER_APPROVED'',''TRAINER_EDITED'',''LOCKED'') NOT NULL DEFAULT ''PENDING_REVIEW'' AFTER status');

CALL add_column_if_missing('weekly_plans', 'review_deadline_at',
    'ALTER TABLE weekly_plans ADD COLUMN review_deadline_at DATETIME NULL AFTER review_state');

CALL add_column_if_missing('weekly_plans', 'publish_at',
    'ALTER TABLE weekly_plans ADD COLUMN publish_at DATETIME NULL COMMENT ''jadwal publish otomatis'' AFTER review_deadline_at');

CALL add_column_if_missing('weekly_plans', 'published_at',
    'ALTER TABLE weekly_plans ADD COLUMN published_at DATETIME NULL COMMENT ''waktu plan benar-benar terlihat client'' AFTER publish_at');

CALL add_column_if_missing('weekly_plans', 'edit_locked_at',
    'ALTER TABLE weekly_plans ADD COLUMN edit_locked_at DATETIME NULL COMMENT ''batas akhir trainer boleh edit'' AFTER published_at');

CALL add_column_if_missing('weekly_plans', 'current_version',
    'ALTER TABLE weekly_plans ADD COLUMN current_version INT NOT NULL DEFAULT 1 AFTER edit_locked_at');

CALL add_column_if_missing('weekly_plans', 'published_version',
    'ALTER TABLE weekly_plans ADD COLUMN published_version INT NOT NULL DEFAULT 0 AFTER current_version');

CALL add_column_if_missing('weekly_plans', 'published_by',
    'ALTER TABLE weekly_plans ADD COLUMN published_by CHAR(36) NULL AFTER published_version');

CALL add_column_if_missing('weekly_plans', 'ai_meta',
    'ALTER TABLE weekly_plans ADD COLUMN ai_meta JSON NULL AFTER published_by');

CALL add_index_if_missing('weekly_plans', 'idx_weekly_published',
    'ALTER TABLE weekly_plans ADD INDEX idx_weekly_published (client_id, status, published_at)');

CALL add_index_if_missing('weekly_plans', 'idx_weekly_publish_at',
    'ALTER TABLE weekly_plans ADD INDEX idx_weekly_publish_at (publish_at, published_at)');

CALL add_index_if_missing('weekly_plans', 'idx_weekly_lock',
    'ALTER TABLE weekly_plans ADD INDEX idx_weekly_lock (edit_locked_at, review_state)');

-- ------------------------------------------------------------
-- 2. workout_items: katalog + soft archive + versi
-- ------------------------------------------------------------
CALL add_column_if_missing('workout_items', 'exercise_id',
    'ALTER TABLE workout_items ADD COLUMN exercise_id VARCHAR(16) NULL COMMENT ''ID katalog exercises'' AFTER workout_plan_id');

CALL add_column_if_missing('workout_items', 'rest_seconds',
    'ALTER TABLE workout_items ADD COLUMN rest_seconds INT NULL AFTER reps');

CALL add_column_if_missing('workout_items', 'is_active',
    'ALTER TABLE workout_items ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER order_index');

CALL add_column_if_missing('workout_items', 'archived_at',
    'ALTER TABLE workout_items ADD COLUMN archived_at DATETIME NULL AFTER is_active');

CALL add_column_if_missing('workout_items', 'version_added',
    'ALTER TABLE workout_items ADD COLUMN version_added INT NOT NULL DEFAULT 1 AFTER archived_at');

CALL add_index_if_missing('workout_items', 'idx_workout_items_active',
    'ALTER TABLE workout_items ADD INDEX idx_workout_items_active (workout_plan_id, is_active)');

CALL add_index_if_missing('workout_items', 'idx_workout_items_exercise',
    'ALTER TABLE workout_items ADD INDEX idx_workout_items_exercise (exercise_id)');

-- ------------------------------------------------------------
-- 3. meal_items: katalog + porsi + soft archive + versi
-- ------------------------------------------------------------
CALL add_column_if_missing('meal_items', 'food_id',
    'ALTER TABLE meal_items ADD COLUMN food_id VARCHAR(16) NULL COMMENT ''ID katalog foods'' AFTER meal_plan_id');

CALL add_column_if_missing('meal_items', 'portion_g',
    'ALTER TABLE meal_items ADD COLUMN portion_g NUMERIC(7,2) NULL COMMENT ''porsi dalam gram'' AFTER portion_description');

CALL add_column_if_missing('meal_items', 'is_active',
    'ALTER TABLE meal_items ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE AFTER fats');

CALL add_column_if_missing('meal_items', 'archived_at',
    'ALTER TABLE meal_items ADD COLUMN archived_at DATETIME NULL AFTER is_active');

CALL add_column_if_missing('meal_items', 'version_added',
    'ALTER TABLE meal_items ADD COLUMN version_added INT NOT NULL DEFAULT 1 AFTER archived_at');

CALL add_index_if_missing('meal_items', 'idx_meal_items_active',
    'ALTER TABLE meal_items ADD INDEX idx_meal_items_active (meal_plan_id, is_active)');

CALL add_index_if_missing('meal_items', 'idx_meal_items_food',
    'ALTER TABLE meal_items ADD INDEX idx_meal_items_food (food_id)');

-- ------------------------------------------------------------
-- 4. daily_step_targets
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- 5. weekly_reports
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- 6. weekly_plan_versions
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- 7. ai_generation_jobs
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- 8. Backfill plan lama yang sudah APPROVED supaya tetap terlihat
--    client setelah filter published_at diterapkan.
-- ------------------------------------------------------------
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
   AND (publish_at IS NULL OR publish_at <= NOW());

-- ------------------------------------------------------------
-- Verifikasi
-- ------------------------------------------------------------
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND (
        (TABLE_NAME = 'weekly_plans' AND COLUMN_NAME IN
            ('review_state','review_deadline_at','publish_at','published_at',
             'edit_locked_at','current_version','published_version','published_by','ai_meta'))
     OR (TABLE_NAME = 'workout_items' AND COLUMN_NAME IN
            ('exercise_id','rest_seconds','is_active','archived_at','version_added'))
     OR (TABLE_NAME = 'meal_items' AND COLUMN_NAME IN
            ('food_id','portion_g','is_active','archived_at','version_added'))
   )
 ORDER BY TABLE_NAME, COLUMN_NAME;

DROP PROCEDURE IF EXISTS add_column_if_missing;
DROP PROCEDURE IF EXISTS add_index_if_missing;
