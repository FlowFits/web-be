-- ============================================================
-- FlowFits - Exercises (katalog latihan)
-- Target : MariaDB 10.4+ (XAMPP) / MySQL 8
-- Dibuat : 2026-11-14
--
-- Sumber: megaGymDataset.csv (2.918 baris, Kaggle MegaGym Dataset).
-- Hasil normalisasi: 2.874 latihan unik, 7 kolom.
--
-- Kolom sengaja ramping, hanya yang dipakai workout plan:
--   nama, body part, equipment, level, tipe, deskripsi.
-- Rating, RatingDesc, dan kolom index dibuang.
--
-- Catatan:
--   Dataset tidak menyediakan sets/reps/weight. Itu diisi trainer/AI
--   saat menyusun workout_items, bukan properti katalog.
--
-- File data:
--   data/workouts/exercises_master.csv   (UTF-8, 2.874 baris)
--   data/workouts/exercises_master.sql   (REPLACE INTO, siap import)
--   data/workouts/exercises_ai.jsonl     (untuk AI/RAG)
--
-- Cara pakai:
--   mysql -u root -p fitness_app < migrations/2026-11-14_exercises_master.sql
--   mysql -u root -p fitness_app < data/workouts/exercises_master.sql
-- ============================================================

USE fitness_app;

CREATE TABLE IF NOT EXISTS exercises (
  exercise_id VARCHAR(16) NOT NULL
    COMMENT 'ID stabil: EX-0001, EX-0002, ...',

  exercise_name VARCHAR(255) NOT NULL,

  body_part VARCHAR(50) NOT NULL
    COMMENT 'Abdominals, Chest, Quadriceps, ...',

  equipment VARCHAR(50) NOT NULL
    COMMENT 'Barbell, Dumbbell, Bodyweight, Cable, ...',

  level ENUM('Beginner', 'Intermediate', 'Expert') NOT NULL,

  exercise_type VARCHAR(50) NOT NULL
    COMMENT 'Strength, Cardio, Stretching, Plyometrics, ...',

  description TEXT DEFAULT NULL
    COMMENT 'deskripsi/instruksi; NULL jika sumber tidak punya',

  PRIMARY KEY (exercise_id),
  UNIQUE KEY uq_exercises_name (exercise_name),
  KEY idx_exercises_body (body_part),
  KEY idx_exercises_equipment (equipment),
  KEY idx_exercises_level (level),
  KEY idx_exercises_type (exercise_type)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Contoh pemakaian:
--   SELECT exercise_id, exercise_name, body_part, equipment, level
--   FROM exercises
--   WHERE body_part = 'Chest'
--     AND equipment IN ('Barbell', 'Dumbbell', 'Bodyweight')
--     AND level IN ('Beginner', 'Intermediate')
--   ORDER BY exercise_name;
--
-- Saat membuat workout item, isi sets/reps/weight secara terpisah:
--   INSERT INTO workout_items
--     (id, workout_plan_id, exercise_name, sets, reps, recommended_weight,
--      notes, order_index)
--   SELECT UUID(), ?, exercise_name, ?, ?, ?, description, ?
--   FROM exercises
--   WHERE exercise_id = ?;
