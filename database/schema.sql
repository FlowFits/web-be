-- MariaDB Database Schema for Fitness Application
-- Based on DBML ER Diagram

-- Create database
CREATE DATABASE IF NOT EXISTS fitness_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE fitness_app;

-- Note: MariaDB does not support CREATE TYPE AS ENUM (PostgreSQL syntax).
-- ENUMs are defined inline on each column instead.

-- ============================================================
-- TABLES
-- ============================================================

-- users table
CREATE TABLE users (
    id CHAR(36) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    full_name VARCHAR(255) NOT NULL,
    role ENUM('TRAINER', 'CLIENT') NOT NULL DEFAULT 'CLIENT',
    avatar_url TEXT,
    fcm_token TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- trainer_clients table (many-to-many relationship between trainers and clients)
CREATE TABLE trainer_clients (
    id CHAR(36) NOT NULL,
    trainer_id CHAR(36) NOT NULL,
    client_id CHAR(36) NOT NULL,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY (trainer_id, client_id)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- health_profiles table
CREATE TABLE health_profiles (
    id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    current_weight NUMERIC(5,2) NOT NULL COMMENT 'dalam kg',
    height NUMERIC(5,2) NOT NULL COMMENT 'dalam cm',
    goal ENUM('WEIGHT_LOSS', 'MAINTENANCE', 'MUSCLE_GAIN') NOT NULL,
    injuries TEXT DEFAULT NULL COMMENT 'array cedera, misal: ["Knee Pain"]',
    allergies TEXT DEFAULT NULL COMMENT 'array alergi, misal: ["Peanut"]',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE KEY (user_id)
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- weekly_plans table
CREATE TABLE weekly_plans (
    id CHAR(36) NOT NULL,
    client_id CHAR(36) NOT NULL,
    trainer_id CHAR(36) DEFAULT NULL,
    week_number INT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status ENUM('DRAFT', 'APPROVED', 'OVERRIDDEN') DEFAULT 'DRAFT',
    ai_raw_response JSON DEFAULT NULL COMMENT 'JSON mentah dari Gemini API',
    eval_message TEXT DEFAULT NULL,
    is_read_by_client BOOLEAN DEFAULT false,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE SET NULL
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- workout_plans table
CREATE TABLE workout_plans (
    id CHAR(36) NOT NULL,
    weekly_plan_id CHAR(36) NOT NULL,
    day ENUM('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY') NOT NULL,
    title VARCHAR(255) NOT NULL COMMENT 'Contoh: Day 1 - Upper Body Push',
    PRIMARY KEY (id),
    FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- workout_items table
CREATE TABLE workout_items (
    id CHAR(36) NOT NULL,
    workout_plan_id CHAR(36) NOT NULL,
    exercise_name VARCHAR(255) NOT NULL,
    sets INT NOT NULL,
    reps INT NOT NULL,
    recommended_weight NUMERIC(5,2) DEFAULT NULL COMMENT 'dalam kg',
    notes TEXT DEFAULT NULL,
    order_index INT DEFAULT 0,
    PRIMARY KEY (id),
    FOREIGN KEY (workout_plan_id) REFERENCES workout_plans(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- meal_plans table
CREATE TABLE meal_plans (
    id CHAR(36) NOT NULL,
    weekly_plan_id CHAR(36) NOT NULL,
    day ENUM('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY') NOT NULL,
    target_calories INT NOT NULL,
    target_protein INT NOT NULL COMMENT 'dalam gram',
    target_carbs INT NOT NULL COMMENT 'dalam gram',
    target_fats INT NOT NULL COMMENT 'dalam gram',
    PRIMARY KEY (id),
    FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- meal_items table
CREATE TABLE meal_items (
    id CHAR(36) NOT NULL,
    meal_plan_id CHAR(36) NOT NULL,
    meal_category ENUM('BREAKFAST', 'LUNCH', 'DINNER', 'SNACK') NOT NULL,
    food_name VARCHAR(255) NOT NULL,
    portion_description VARCHAR(255) DEFAULT NULL COMMENT 'Contoh: 200gr Dada Ayam',
    calories INT DEFAULT 0,
    PRIMARY KEY (id),
    FOREIGN KEY (meal_plan_id) REFERENCES meal_plans(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- daily_logs table
CREATE TABLE daily_logs (
    id CHAR(36) NOT NULL,
    client_id CHAR(36) NOT NULL,
    log_date DATE NOT NULL,
    logged_weight NUMERIC(5,2) DEFAULT NULL,
    step_count INT DEFAULT 0,
    notes TEXT DEFAULT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    PRIMARY KEY (id),
    UNIQUE KEY (client_id, log_date),
    FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- daily_workout_logs table
CREATE TABLE daily_workout_logs (
    id CHAR(36) NOT NULL,
    daily_log_id CHAR(36) NOT NULL,
    workout_item_id CHAR(36) NOT NULL,
    is_completed BOOLEAN DEFAULT false,
    completed_at TIMESTAMP DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY (daily_log_id, workout_item_id),
    FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,
    FOREIGN KEY (workout_item_id) REFERENCES workout_items(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- daily_meal_logs table
CREATE TABLE daily_meal_logs (
    id CHAR(36) NOT NULL,
    daily_log_id CHAR(36) NOT NULL,
    meal_item_id CHAR(36) NOT NULL,
    is_completed BOOLEAN DEFAULT false,
    completed_at TIMESTAMP DEFAULT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY (daily_log_id, meal_item_id),
    FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,
    FOREIGN KEY (meal_item_id) REFERENCES meal_items(id) ON DELETE CASCADE
) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ============================================================
-- INDEXES & ADDITIONAL CONSTRAINTS
-- ============================================================

-- Additional indexes for performance
CREATE INDEX idx_user_role ON users(role);
CREATE INDEX idx_health_user ON health_profiles(user_id);
CREATE INDEX idx_weekly_client ON weekly_plans(client_id);
CREATE INDEX idx_weekly_trainer ON weekly_plans(trainer_id);
CREATE INDEX idx_meal_weekly ON meal_plans(weekly_plan_id);
CREATE INDEX idx_workout_weekly ON workout_plans(weekly_plan_id);
CREATE INDEX idx_daily_log_client ON daily_logs(client_id);
CREATE INDEX idx_daily_workout_log ON daily_workout_logs(daily_log_id);
CREATE INDEX idx_daily_meal_log ON daily_meal_logs(daily_log_id);

-- Note: UUIDs use CHAR(36) with hyphens format (e.g., "550e8400-e29b-41d4-a716-446655440000")
-- MariaDB 10.7+ supports native UUID type if preferred