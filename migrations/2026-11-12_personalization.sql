-- ============================================================
-- FlowFits — Personalization Schema
-- Target : MariaDB 10.4+ (XAMPP) / MySQL 8
-- Dibuat : 2026-11-12
--
-- Isi:
--   1. Kolom personalisasi tambahan di health_profiles
--   2. client_health_histories   (riwayat penyakit/cedera/operasi/obat)
--   3. client_body_measurements  (riwayat ukuran tubuh)
--   4. client_preferences        (preferensi diet, alat, waktu)
--   5. View v_client_personalization (konteks siap pakai untuk RAG)
--
-- PENTING:
--   seed.js melakukan DROP TABLE lalu CREATE ulang. Kalau DDL ini
--   hanya dijalankan manual, tabel akan HILANG setelah `npm run seed`.
--   Salin juga blok CREATE TABLE di bawah ke createSchema() pada
--   seed.js dan ke database.sql. Lihat migrations/README.md.
-- ============================================================

USE fitness_app;

-- ------------------------------------------------------------
-- 1. health_profiles: tambah data yang dibutuhkan untuk
--    BMR/TDEE dan penyesuaian program.
--    Catatan: `ADD COLUMN IF NOT EXISTS` khusus MariaDB.
--    Untuk MySQL 8, hapus bagian "IF NOT EXISTS".
-- ------------------------------------------------------------
ALTER TABLE health_profiles
  ADD COLUMN IF NOT EXISTS age INT DEFAULT NULL
    COMMENT 'umur dalam tahun, untuk BMR (Mifflin-St Jeor)' AFTER height,
  ADD COLUMN IF NOT EXISTS gender ENUM('MALE','FEMALE','OTHER') DEFAULT NULL
    COMMENT 'dipetakan dari form mobile: Male/Female/Others' AFTER age,
  ADD COLUMN IF NOT EXISTS activity_level
    ENUM('SEDENTARY','LIGHT','MODERATE','ACTIVE','VERY_ACTIVE') DEFAULT NULL
    COMMENT 'pengali TDEE' AFTER goal,
  ADD COLUMN IF NOT EXISTS experience_level
    ENUM('BEGINNER','INTERMEDIATE','ADVANCED') DEFAULT NULL
    COMMENT 'menentukan volume & kompleksitas latihan' AFTER activity_level,
  ADD COLUMN IF NOT EXISTS target_weight_kg NUMERIC(5,2) DEFAULT NULL
    COMMENT 'target berat, mis. untuk WEIGHT_LOSS' AFTER current_weight,
  ADD COLUMN IF NOT EXISTS target_date DATE DEFAULT NULL
    COMMENT 'target waktu pencapaian' AFTER target_weight_kg;

-- ------------------------------------------------------------
-- 2. Riwayat kesehatan / kondisi tubuh (banyak baris per user)
--    Berbeda dari health_profiles yang hanya snapshot 1:1.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS client_health_histories (
  id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  category ENUM(
    'CONDITION',       -- asma, diabetes, hipertensi, kolesterol
    'INJURY',          -- cedera ACL, low back pain
    'SURGERY',         -- operasi lutut 2023
    'MEDICATION',      -- obat rutin
    'ALLERGY',         -- alergi makanan/obat
    'FAMILY_HISTORY',  -- riwayat keluarga
    'OTHER'
  ) NOT NULL,
  name VARCHAR(255) NOT NULL COMMENT 'mis. "Asma", "Cedera ACL kanan"',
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
  CONSTRAINT fk_health_history_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_health_history_dates
    CHECK (resolved_at IS NULL OR diagnosed_at IS NULL OR resolved_at >= diagnosed_at)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 3. Riwayat ukuran tubuh (time series)
--    Satu baris per user per tanggal (UNIQUE user_id + measured_at).
--    Kalau butuh lebih dari satu pengukuran per hari, hapus UNIQUE
--    dan sisakan index biasa.
-- ------------------------------------------------------------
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
  CONSTRAINT fk_body_measurement_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_body_fat_pct
    CHECK (body_fat_pct IS NULL OR (body_fat_pct >= 1 AND body_fat_pct <= 70)),
  CONSTRAINT chk_body_weight
    CHECK (weight_kg IS NULL OR (weight_kg > 0 AND weight_kg <= 500)),
  CONSTRAINT chk_body_height
    CHECK (height_cm IS NULL OR (height_cm > 0 AND height_cm <= 300))
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 4. Preferensi user (1:1) — dipakai untuk filter sebelum
--    retrieval/embedding, bukan setelah LLM mengarang.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS client_preferences (
  user_id CHAR(36) NOT NULL,
  dietary_pattern ENUM(
    'OMNIVORE','VEGETARIAN','VEGAN','PESCATARIAN','KETO','OTHER'
  ) NOT NULL DEFAULT 'OMNIVORE',
  halal_required BOOLEAN NOT NULL DEFAULT FALSE,
  food_dislikes TEXT DEFAULT NULL COMMENT 'JSON array, mis. ["brokoli","jeroan"]',
  food_intolerances TEXT DEFAULT NULL COMMENT 'JSON array, mis. ["laktosa"]',
  budget_level ENUM('LOW','MEDIUM','HIGH') DEFAULT NULL,
  max_cooking_minutes INT DEFAULT NULL COMMENT 'batas waktu masak per sesi',
  equipment_access ENUM('NONE','HOME_BASIC','HOME_DUMBBELLS','FULL_GYM') DEFAULT NULL,
  preferred_workout_time ENUM('MORNING','AFTERNOON','EVENING','NIGHT') DEFAULT NULL,
  sleep_time TIME DEFAULT NULL,
  wake_time TIME DEFAULT NULL,
  weekly_availability JSON DEFAULT NULL
    COMMENT 'menit tersedia per hari, mis. {"MONDAY":60,"WEDNESDAY":45}',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_client_prefs_user
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_cooking_minutes
    CHECK (max_cooking_minutes IS NULL OR (max_cooking_minutes >= 0 AND max_cooking_minutes <= 240))
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------------------------------------------------
-- 5. View konteks personalisasi — satu query untuk membangun
--    prompt/embedding profil user. Termasuk pengukuran terakhir.
-- ------------------------------------------------------------
CREATE OR REPLACE VIEW v_client_personalization AS
SELECT
  u.id            AS user_id,
  u.full_name,
  hp.goal,
  hp.age,
  hp.gender,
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
  cp.max_cooking_minutes,
  cp.equipment_access,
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

-- ============================================================
-- CONTOH PEMAKAIAN (boleh dihapus)
-- ============================================================
-- INSERT INTO client_health_histories
--   (id, user_id, category, name, severity, status, diagnosed_at, notes)
-- VALUES
--   (UUID(), '<user_id>', 'CONDITION', 'Asma', 'MODERATE', 'MANAGED', '2015-06-01',
--    'Kambuh saat udara dingin');
--
-- INSERT INTO client_body_measurements
--   (id, user_id, measured_at, weight_kg, height_cm, body_fat_pct, waist_cm)
-- VALUES
--   (UUID(), '<user_id>', CURDATE(), 78.50, 172.00, 21.5, 86.00);
--
-- INSERT INTO client_preferences
--   (user_id, dietary_pattern, halal_required, food_dislikes, budget_level,
--    max_cooking_minutes, equipment_access, preferred_workout_time)
-- VALUES
--   ('<user_id>', 'OMNIVORE', TRUE, '["jeroan"]', 'MEDIUM', 30, 'HOME_DUMBBELLS', 'EVENING');
--
-- SELECT * FROM v_client_personalization WHERE user_id = '<user_id>';

-- ============================================================
-- ROLLBACK (jalankan manual bila perlu)
-- ============================================================
-- DROP VIEW IF EXISTS v_client_personalization;
-- DROP TABLE IF EXISTS client_preferences;
-- DROP TABLE IF EXISTS client_body_measurements;
-- DROP TABLE IF EXISTS client_health_histories;
-- ALTER TABLE health_profiles
--   DROP COLUMN IF EXISTS target_date,
--   DROP COLUMN IF EXISTS target_weight_kg,
--   DROP COLUMN IF EXISTS experience_level,
--   DROP COLUMN IF EXISTS activity_level,
--   DROP COLUMN IF EXISTS gender,
--   DROP COLUMN IF EXISTS age;
