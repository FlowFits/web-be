-- ============================================================
-- Migration: 2026-12-04_custom_meal_substitute.sql
-- ============================================================
-- Tujuan:
--   * menandai custom meal yang menggantikan menu plan pada kategori
--     Sarapan / Makan Siang / Makan Malam (Snack tidak pernah mengganti)
--
-- Kompatibel MySQL 8.0.30 (Laragon). Idempotent.
--
-- Cara menerapkan:
--   mysql -u root fitness_app < migrations/2026-12-04_custom_meal_substitute.sql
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

CALL add_column_if_missing('custom_meals', 'is_substitute',
    'ALTER TABLE custom_meals ADD COLUMN is_substitute BOOLEAN NOT NULL DEFAULT FALSE AFTER estimate_cache_id');

DROP PROCEDURE IF EXISTS add_column_if_missing;
