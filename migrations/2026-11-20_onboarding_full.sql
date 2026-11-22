-- ============================================================
-- Migration: 2026-11-20_onboarding_full.sql
-- ============================================================
-- Tujuan: seluruh langkah onboarding mobile (Step 1/2/3) bisa
-- tersimpan ke backend sehingga AI/LLM punya konteks personalisasi
-- yang lengkap.
--
-- Ditambahkan:
--   1. health_profiles.bmi                  (Step 1, nilai turunan berat/tinggi)
--   2. client_preferences.workout_frequency (Step 2)
--   3. client_preferences.session_duration   (Step 2)
--   4. client_preferences.workout_styles     (Step 2, multi-select)
--   5. client_preferences.meal_frequency     (Step 3)
--   6. client_preferences.supplements        (Step 3, multi-select)
--   7. verification.type                    (OTP: register vs forget-password)
--   8. v_client_personalization ditambah kolom di atas
--
-- Kompatibel MySQL 8.0.30 (Laragon). TIDAK memakai
-- `ADD COLUMN IF NOT EXISTS` karena itu sintaks MariaDB.
-- Setiap ALTER dijaga lewat information_schema sehingga aman
-- dijalankan berulang (idempotent).
--
-- Cara menerapkan:
--   mysql -u root fitness_app < migrations/2026-11-20_onboarding_full.sql
--
-- PENTING: sinkronkan juga `database.sql` dan `seed.js`
-- (lihat migrations/README.md) — `npm run seed` men-drop & membuat
-- ulang schema, jadi DDL yang hanya ada di file ini akan hilang.
-- ============================================================

DELIMITER $$

-- Helper: jalankan ALTER hanya kalau kolom belum ada.
DROP PROCEDURE IF EXISTS add_column_if_missing $$
CREATE PROCEDURE add_column_if_missing(
    IN p_table VARCHAR(64),
    IN p_column VARCHAR(64),
    IN p_ddl    VARCHAR(512)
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

-- ------------------------------------------------------------
-- 1. health_profiles.bmi
-- ------------------------------------------------------------
CALL add_column_if_missing('health_profiles', 'bmi',
    'ALTER TABLE health_profiles ADD COLUMN bmi DECIMAL(4,1) NULL COMMENT ''kg/m2, dipakai AI menentukan intensitas awal'' AFTER target_date');

-- ------------------------------------------------------------
-- 2-6. client_preferences: 5 kolom baru dari Step 2 & Step 3
-- ------------------------------------------------------------
CALL add_column_if_missing('client_preferences', 'workout_frequency',
    'ALTER TABLE client_preferences ADD COLUMN workout_frequency VARCHAR(32) NULL COMMENT ''mis. 3 Hari / Minggu'' AFTER equipment_access');

CALL add_column_if_missing('client_preferences', 'session_duration',
    'ALTER TABLE client_preferences ADD COLUMN session_duration VARCHAR(32) NULL COMMENT ''mis. 45 Menit'' AFTER workout_frequency');

CALL add_column_if_missing('client_preferences', 'workout_styles',
    'ALTER TABLE client_preferences ADD COLUMN workout_styles JSON NULL COMMENT ''JSON array gaya latihan'' AFTER session_duration');

CALL add_column_if_missing('client_preferences', 'meal_frequency',
    'ALTER TABLE client_preferences ADD COLUMN meal_frequency VARCHAR(32) NULL COMMENT ''mis. 3x Makan + 1 Snack'' AFTER budget_level');

CALL add_column_if_missing('client_preferences', 'supplements',
    'ALTER TABLE client_preferences ADD COLUMN supplements JSON NULL COMMENT ''JSON array suplemen'' AFTER meal_frequency');

-- ------------------------------------------------------------
-- 7. verification.type
--    Dulu semua OTP dianggap 'forget-password'. Sekarang OTP
--    juga dipakai untuk verifikasi register, jadi jenisnya harus
--    disimpan supaya kode OTP register tidak bisa dipakai untuk
--    reset password (dan sebaliknya).
-- ------------------------------------------------------------
CALL add_column_if_missing('verification', 'type',
    'ALTER TABLE verification ADD COLUMN type VARCHAR(32) NOT NULL DEFAULT ''forget-password'' AFTER value');

-- ------------------------------------------------------------
-- 8. View konteks RAG — tambahkan kolom baru
-- ------------------------------------------------------------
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

-- ------------------------------------------------------------
-- Verifikasi
-- ------------------------------------------------------------
SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
  FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE()
   AND (
        (TABLE_NAME = 'health_profiles'         AND COLUMN_NAME = 'bmi')
     OR (TABLE_NAME = 'client_preferences'      AND COLUMN_NAME IN
           ('workout_frequency','session_duration','workout_styles',
            'meal_frequency','supplements'))
     OR (TABLE_NAME = 'verification'            AND COLUMN_NAME = 'type')
   )
 ORDER BY TABLE_NAME, COLUMN_NAME;

-- ------------------------------------------------------------
-- Bersihkan helper (opsional; dihapus otomatis kalau tidak)
-- ------------------------------------------------------------
DROP PROCEDURE IF EXISTS add_column_if_missing;
