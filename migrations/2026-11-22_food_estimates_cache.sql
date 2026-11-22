-- ============================================================
-- FlowFits - Shared AI Food Estimates Cache
-- Target : MariaDB 10.4+ (XAMPP) / MySQL 8
-- Dibuat : 2026-11-22
--
-- Menyimpan hasil estimasi AI untuk makanan yang belum ada di
-- tabel master `foods` agar dapat dipakai ulang oleh user lain
-- tanpa memanggil AI berulang kali dan tanpa mengotori katalog
-- utama `foods`.
-- ============================================================

USE fitness_app;

CREATE TABLE IF NOT EXISTS food_estimates_cache (
  id CHAR(36) NOT NULL,
  normalized_key VARCHAR(255) NOT NULL
    COMMENT 'Kunci normalisasi nama makanan untuk 1 porsi standar',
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
