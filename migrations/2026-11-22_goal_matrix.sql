-- ============================================================
-- Migration: 2026-11-22_goal_matrix.sql
-- ============================================================
-- Tujuan: menyelaraskan enum `health_profiles.goal` dengan matriks
-- "Target Utama (Fitness Goal)" di health profile mobile.
--
-- Matriks mobile (Step 1):
--   Weight Loss, Muscle Gain, Recomposition, Endurance
--
-- Sebelumnya Recomposition & Endurance dipetakan ke MAINTENANCE,
-- sehingga pilihan user tidak bisa ditampilkan kembali dengan benar
-- di halaman Profile.
--
-- Catatan:
--   - MODIFY COLUMN aman dijalankan berulang (idempotent).
--   - Data lama tidak diubah. Baris MAINTENANCE tetap MAINTENANCE.
--
-- Cara menerapkan:
--   mysql -u root fitness_app < migrations/2026-11-22_goal_matrix.sql
--
-- PENTING: sinkronkan juga `database.sql` dan `seed.js`.
-- ============================================================

ALTER TABLE health_profiles
  MODIFY COLUMN goal ENUM(
    'WEIGHT_LOSS',
    'MAINTENANCE',
    'MUSCLE_GAIN',
    'RECOMPOSITION',
    'ENDURANCE'
  ) NOT NULL;
