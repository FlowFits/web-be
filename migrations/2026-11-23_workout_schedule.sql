-- ============================================================
-- Migration: 2026-11-23_workout_schedule.sql
-- ============================================================
-- Tujuan:
--   * menyimpan hari latihan pilihan user (Senin-Minggu)
--   * menyimpan waktu terakhir jadwal diubah (cooldown 7 hari)
--   * menyediakan kolom baru di v_client_personalization untuk AI
--
-- Kompatibel MySQL 8.0.30 (Laragon). Idempotent.
--
-- Cara menerapkan:
--   mysql -u root fitness_app < migrations/2026-11-23_workout_schedule.sql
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

DELIMITER ;

CALL add_column_if_missing('client_preferences', 'workout_days',
    'ALTER TABLE client_preferences ADD COLUMN workout_days JSON NULL COMMENT ''JSON array hari latihan, mis. ["MONDAY","WEDNESDAY"]'' AFTER weekly_availability');

CALL add_column_if_missing('client_preferences', 'schedule_updated_at',
    'ALTER TABLE client_preferences ADD COLUMN schedule_updated_at DATETIME NULL COMMENT ''kapan user terakhir mengubah jadwal latihan'' AFTER workout_days');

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
WHERE u.role = 'CLIENT';

-- Verifikasi
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME = 'client_preferences'
   AND COLUMN_NAME IN ('workout_days', 'schedule_updated_at')
 ORDER BY COLUMN_NAME;

DROP PROCEDURE IF EXISTS add_column_if_missing;
