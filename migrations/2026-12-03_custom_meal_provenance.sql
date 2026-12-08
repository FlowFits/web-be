-- ============================================================
-- Migration: 2026-12-03_custom_meal_provenance.sql
-- ============================================================
-- Tujuan:
--   * melacak asal nilai gizi custom meal (katalog/cache/AI/riwayat/manual)
--   * menyimpan gram porsi agar riwayat bisa dipakai ulang dan diskalakan
--
-- Kompatibel MySQL 8.0.30 (Laragon). Idempotent.
--
-- Cara menerapkan:
--   mysql -u root fitness_app < migrations/2026-12-03_custom_meal_provenance.sql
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

CALL add_column_if_missing('custom_meals', 'source',
    'ALTER TABLE custom_meals ADD COLUMN source ENUM(''manual'',''catalog'',''shared_cache'',''ai'',''heuristic'',''user_history'') NOT NULL DEFAULT ''manual'' AFTER meal_category');

CALL add_column_if_missing('custom_meals', 'food_id',
    'ALTER TABLE custom_meals ADD COLUMN food_id VARCHAR(16) NULL AFTER source');

CALL add_column_if_missing('custom_meals', 'estimate_cache_id',
    'ALTER TABLE custom_meals ADD COLUMN estimate_cache_id CHAR(36) NULL AFTER food_id');

CALL add_column_if_missing('custom_meals', 'portion_g',
    'ALTER TABLE custom_meals ADD COLUMN portion_g NUMERIC(7,2) NULL AFTER portion_description');

DROP PROCEDURE IF EXISTS add_column_if_missing;
