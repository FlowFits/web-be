-- ============================================================
-- FlowFits - Foods (single source of truth untuk meal plan)
-- Target : MariaDB 10.4+ (XAMPP) / MySQL 8
-- Dibuat : 2026-11-12
--
-- Satu tabel untuk dua sumber:
--   1. Menu Indonesia  (nutrition.csv)
--   2. Menu internasional (food_menu_nutrition_dataset.csv)
--
-- SEMUA nilai gizi disimpan PER 100 G.
-- Tidak ada serving_size_g yang berbeda-beda; porsi dihitung di aplikasi:
--   nilai_porsi = nilai_per_100g * gram_porsi / 100
--
-- Kolom sengaja ramping, hanya yang dipakai meal plan:
--   nama, tipe menu, kalori, protein, lemak, karbohidrat (per 100 g).
--
-- Grain: 1 baris = 1 makanan unik per tipe menu.
-- Baris yang mustahil / kalori tidak cocok dengan makro sudah dibuang
-- saat generate dan dicatat di data/foods/foods_rejected.csv.
--
-- File data:
--   data/foods/foods_master.csv   (UTF-8, 1.393 baris)
--   data/foods/foods_master.sql   (REPLACE INTO, siap import)
--   data/foods/foods_ai.jsonl     (untuk AI/RAG: objek + kalimat)
--
-- Cara pakai:
--   mysql -u root -p fitness_app < migrations/2026-11-12_foods_master.sql
--   mysql -u root -p fitness_app < data/foods/foods_master.sql
-- ============================================================

USE fitness_app;

CREATE TABLE IF NOT EXISTS foods (
  food_id VARCHAR(16) NOT NULL
    COMMENT 'ID stabil: IDN-0001 (Indonesia) / MNU-0001 (internasional)',

  food_name VARCHAR(255) NOT NULL,

  menu_type ENUM('INDONESIA', 'INTERNATIONAL') NOT NULL
    COMMENT 'asal menu, bukan kategori makanan',

  calories_per_100g DECIMAL(7,2) NOT NULL DEFAULT 0
    COMMENT 'kkal per 100 g',

  protein_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0
    COMMENT 'gram protein per 100 g',

  fat_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0
    COMMENT 'gram lemak per 100 g',

  carbs_g_per_100g DECIMAL(6,2) NOT NULL DEFAULT 0
    COMMENT 'gram karbohidrat per 100 g',

  PRIMARY KEY (food_id),
  UNIQUE KEY uq_foods_menu_name (menu_type, food_name),
  KEY idx_foods_name (food_name),
  KEY idx_foods_menu_type (menu_type)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Contoh pemakaian:
--   SELECT food_id, food_name, calories_per_100g,
--          protein_g_per_100g, fat_g_per_100g, carbs_g_per_100g
--   FROM foods
--   WHERE menu_type = 'INDONESIA'
--   ORDER BY food_name;
--
-- Porsi 150 g:
--   kalori = calories_per_100g * 150 / 100
--
-- Jika ingin menyimpan makro di meal_items juga, tambahkan:
--   ALTER TABLE meal_items
--     ADD COLUMN protein_g DECIMAL(6,2) DEFAULT 0 AFTER calories,
--     ADD COLUMN fat_g DECIMAL(6,2) DEFAULT 0 AFTER protein_g,
--     ADD COLUMN carbs_g DECIMAL(6,2) DEFAULT 0 AFTER fat_g;
