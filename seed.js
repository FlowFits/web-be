/* Seed database fitness_app + dummy data dashboard */
const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const mysql = require('mysql2/promise');
require('dotenv').config();

const PASSWORD = 'password123';

async function createSchema(conn) {
  await conn.query(`CREATE DATABASE IF NOT EXISTS fitness_app CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE fitness_app`);

  const tables = [
    `DROP TABLE IF EXISTS custom_meals`,
    `DROP TABLE IF EXISTS trainer_invites`,
    `DROP TABLE IF EXISTS verification`,
    `DROP TABLE IF EXISTS daily_meal_logs`,
    `DROP TABLE IF EXISTS daily_workout_logs`,
    `DROP TABLE IF EXISTS daily_logs`,
    `DROP TABLE IF EXISTS meal_items`,
    `DROP TABLE IF EXISTS meal_plans`,
    `DROP TABLE IF EXISTS workout_items`,
    `DROP TABLE IF EXISTS workout_plans`,
    `DROP TABLE IF EXISTS weekly_plans`,
    `DROP TABLE IF EXISTS health_profiles`,
    `DROP TABLE IF EXISTS trainer_clients`,
    `DROP TABLE IF EXISTS users`,
  ];
  for (const sql of tables) await conn.query(sql);

  await conn.query(`
    CREATE TABLE users (
      id CHAR(36) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      full_name VARCHAR(255) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('TRAINER','CLIENT') NOT NULL DEFAULT 'CLIENT',
      avatar_url TEXT,
      fcm_token TEXT,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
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
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE health_profiles (
      id CHAR(36) NOT NULL,
      user_id CHAR(36) NOT NULL,
      current_weight NUMERIC(5,2) NOT NULL,
      height NUMERIC(5,2) NOT NULL,
      goal ENUM('WEIGHT_LOSS','MAINTENANCE','MUSCLE_GAIN') NOT NULL,
      injuries TEXT DEFAULT NULL,
      allergies TEXT DEFAULT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      UNIQUE KEY (user_id)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE weekly_plans (
      id CHAR(36) NOT NULL,
      client_id CHAR(36) NOT NULL,
      trainer_id CHAR(36) DEFAULT NULL,
      week_number INT NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NOT NULL,
      status ENUM('DRAFT','APPROVED','OVERRIDDEN') DEFAULT 'DRAFT',
      ai_raw_response JSON DEFAULT NULL,
      eval_message TEXT DEFAULT NULL,
      is_read_by_client BOOLEAN DEFAULT false,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE SET NULL
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE workout_plans (
      id CHAR(36) NOT NULL,
      weekly_plan_id CHAR(36) NOT NULL,
      day ENUM('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY') NOT NULL,
      title VARCHAR(255) NOT NULL,
      PRIMARY KEY (id),
      FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE workout_items (
      id CHAR(36) NOT NULL,
      workout_plan_id CHAR(36) NOT NULL,
      exercise_name VARCHAR(255) NOT NULL,
      sets INT NOT NULL,
      reps INT NOT NULL,
      recommended_weight NUMERIC(5,2) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      order_index INT DEFAULT 0,
      PRIMARY KEY (id),
      FOREIGN KEY (workout_plan_id) REFERENCES workout_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE meal_plans (
      id CHAR(36) NOT NULL,
      weekly_plan_id CHAR(36) NOT NULL,
      day ENUM('MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY') NOT NULL,
      target_calories INT NOT NULL,
      target_protein INT NOT NULL,
      target_carbs INT NOT NULL,
      target_fats INT NOT NULL,
      PRIMARY KEY (id),
      FOREIGN KEY (weekly_plan_id) REFERENCES weekly_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE meal_items (
      id CHAR(36) NOT NULL,
      meal_plan_id CHAR(36) NOT NULL,
      meal_category ENUM('BREAKFAST','LUNCH','DINNER','SNACK') NOT NULL,
      food_name VARCHAR(255) NOT NULL,
      portion_description VARCHAR(255) DEFAULT NULL,
      calories INT DEFAULT 0,
      protein INT DEFAULT 0,
      carbs INT DEFAULT 0,
      fats INT DEFAULT 0,
      PRIMARY KEY (id),
      FOREIGN KEY (meal_plan_id) REFERENCES meal_plans(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE verification (
      id VARCHAR(36) NOT NULL PRIMARY KEY,
      identifier VARCHAR(255) NOT NULL,
      value VARCHAR(255) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_verification_identifier (identifier)
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE custom_meals (
      id CHAR(36) NOT NULL PRIMARY KEY,
      client_id CHAR(36) NOT NULL,
      daily_log_id CHAR(36) NOT NULL,
      meal_category ENUM('BREAKFAST','LUNCH','DINNER','SNACK') NOT NULL,
      food_name VARCHAR(255) NOT NULL,
      portion_description VARCHAR(255) DEFAULT NULL,
      calories INT NOT NULL DEFAULT 0,
      protein INT NOT NULL DEFAULT 0,
      carbs INT NOT NULL DEFAULT 0,
      fats INT NOT NULL DEFAULT 0,
      logged_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (client_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE trainer_invites (
      id CHAR(36) NOT NULL PRIMARY KEY,
      trainer_id CHAR(36) NOT NULL,
      client_email VARCHAR(255) NOT NULL,
      invite_code VARCHAR(32) NOT NULL UNIQUE,
      status ENUM('PENDING', 'ACCEPTED', 'EXPIRED') DEFAULT 'PENDING',
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (trainer_id) REFERENCES users(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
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
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE daily_workout_logs (
      id CHAR(36) NOT NULL,
      daily_log_id CHAR(36) NOT NULL,
      workout_item_id CHAR(36) NOT NULL,
      is_completed BOOLEAN DEFAULT false,
      completed_at DATETIME DEFAULT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY (daily_log_id, workout_item_id),
      FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,
      FOREIGN KEY (workout_item_id) REFERENCES workout_items(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);

  await conn.query(`
    CREATE TABLE daily_meal_logs (
      id CHAR(36) NOT NULL,
      daily_log_id CHAR(36) NOT NULL,
      meal_item_id CHAR(36) NOT NULL,
      is_completed BOOLEAN DEFAULT false,
      completed_at DATETIME DEFAULT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY (daily_log_id, meal_item_id),
      FOREIGN KEY (daily_log_id) REFERENCES daily_logs(id) ON DELETE CASCADE,
      FOREIGN KEY (meal_item_id) REFERENCES meal_items(id) ON DELETE CASCADE
    ) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci
  `);
}

function dateOffset(daysAgo) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

/* pilih N index completed, sebar merata dari 0..total-1 */
function pickCompletedSet(total, completedCount) {
  const set = new Set();
  const n = Math.min(completedCount, total);
  if (n <= 0) return set;
  for (let i = 0; i < n; i++) {
    set.add(Math.round((i * (total - 1)) / Math.max(n - 1, 1)));
  }
  return set;
}

async function seed() {
  const root = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: +(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
  });
  await createSchema(root);
  await root.changeUser({ database: process.env.DB_NAME || 'fitness_app' });
  const conn = root;
  try {

    const passwordHash = await bcrypt.hash(PASSWORD, 10);

    // TRAINER
    const trainerId = uuidv4();
    await conn.query(
      `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'TRAINER')`,
      [trainerId, 'trainer@flowfits.test', 'Coach Naufal', passwordHash]
    );

    // CLIENTS — nama sama kayak dummy lama; targetRate dipakai hitung jumlah completed
    const clients = [
      { name: 'Bima Sakti', email: 'bima@flowfits.test', weight: 78.5, height: 172, goal: 'MUSCLE_GAIN', targetRate: 82 },
      { name: 'Tren Rukmana', email: 'tren@flowfits.test', weight: 92.3, height: 175, goal: 'WEIGHT_LOSS', targetRate: 64 },
      { name: 'Laras Maharani', email: 'laras@flowfits.test', weight: 55.2, height: 160, goal: 'MAINTENANCE', targetRate: 96 },
    ];

    const days = 7;
    const workoutsPerDay = ['Upper Body Push', 'Lower Body', 'Upper Body Pull', 'Full Body', 'Push + Core', 'Leg Day', 'Active Recovery'];
    const daysEnum = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];

    for (let ci = 0; ci < clients.length; ci++) {
      const c = clients[ci];
      const clientId = uuidv4();

      await conn.query(
        `INSERT INTO users (id, email, full_name, password_hash, role) VALUES (?, ?, ?, ?, 'CLIENT')`,
        [clientId, c.email, c.name, passwordHash]
      );

      await conn.query(
        `INSERT INTO trainer_clients (id, trainer_id, client_id, is_active) VALUES (?, ?, ?, true)`,
        [uuidv4(), trainerId, clientId]
      );

      await conn.query(
        `INSERT INTO health_profiles (id, user_id, current_weight, height, goal, injuries, allergies) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [uuidv4(), clientId, c.weight, c.height, c.goal, '[]', '[]']
      );

      // weekly plan minggu ini
      const weeklyPlanId = uuidv4();
      const start = dateOffset(6); // 6 hari lalu = Senin-ish
      const end = dateOffset(0);
      await conn.query(
        `INSERT INTO weekly_plans (id, client_id, trainer_id, week_number, start_date, end_date, status) VALUES (?, ?, ?, 1, ?, ?, 'APPROVED')`,
        [weeklyPlanId, clientId, trainerId, start, end]
      );

      // workout plan + items
      const workoutItemIds = [];
      for (let d = 0; d < days; d++) {
        const wpId = uuidv4();
        const day = daysEnum[d % 7];
        await conn.query(
          `INSERT INTO workout_plans (id, weekly_plan_id, day, title) VALUES (?, ?, ?, ?)`,
          [wpId, weeklyPlanId, day, `Day ${d + 1} - ${workoutsPerDay[d]}`]
        );
        const exercises = [
          { name: 'Bench Press', sets: 4, reps: 8, w: 60 },
          { name: 'Squat', sets: 4, reps: 6, w: 80 },
          { name: 'Pull Up', sets: 3, reps: 10, w: 0 },
        ];
        for (let e = 0; e < exercises.length; e++) {
          const itemId = uuidv4();
          await conn.query(
            `INSERT INTO workout_items (id, workout_plan_id, exercise_name, sets, reps, recommended_weight, order_index) VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [itemId, wpId, exercises[e].name, exercises[e].sets, exercises[e].reps, exercises[e].w, e]
          );
          workoutItemIds.push(itemId);
        }
      }

      // meal plan + items
      const mealItemIds = [];
      for (let d = 0; d < days; d++) {
        const mpId = uuidv4();
        const day = daysEnum[d % 7];
        await conn.query(
          `INSERT INTO meal_plans (id, weekly_plan_id, day, target_calories, target_protein, target_carbs, target_fats) VALUES (?, ?, ?, 2200, 150, 250, 70)`,
          [mpId, weeklyPlanId, day]
        );
        const meals = [
          { cat: 'BREAKFAST', food: 'Oatmeal + Whey', portion: '80gr oat', cal: 450, prot: 35, carb: 55, fat: 8 },
          { cat: 'LUNCH', food: 'Dada Ayam + Nasi', portion: '200gr ayam', cal: 650, prot: 50, carb: 80, fat: 12 },
          { cat: 'DINNER', food: 'Salmon + Salad', portion: '150gr salmon', cal: 550, prot: 40, carb: 20, fat: 25 },
        ];
        for (const m of meals) {
          const itemId = uuidv4();
          await conn.query(
            `INSERT INTO meal_items (id, meal_plan_id, meal_category, food_name, portion_description, calories, protein, carbs, fats) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [itemId, mpId, m.cat, m.food, m.portion, m.cal, m.prot, m.carb, m.fat]
          );
          mealItemIds.push(itemId);
        }
      }

      // daily_logs 7 hari + workout/meal logs
      // 7 days × 3 workout items = 21 slots; 7 × 3 meal = 21 slots; total 42
      const totalWorkoutSlots = workoutItemIds.length;
      const totalMealSlots = mealItemIds.length;
      const totalSlots = totalWorkoutSlots + totalMealSlots;
      const totalCompleted = Math.round((c.targetRate / 100) * totalSlots);
      // split completed across workout+meal proportionally
      const workoutCompletedTarget = Math.round((totalWorkoutSlots / totalSlots) * totalCompleted);
      const mealCompletedTarget = totalCompleted - workoutCompletedTarget;
      const workoutDoneSet = pickCompletedSet(totalWorkoutSlots, workoutCompletedTarget);
      const mealDoneSet = pickCompletedSet(totalMealSlots, mealCompletedTarget);

      let wIdx = 0;
      let mIdx = 0;
      for (let d = 0; d < days; d++) {
        const dailyLogId = uuidv4();
        const logDate = dateOffset(days - 1 - d);
        const weight = (c.weight + (d - 3) * 0.15).toFixed(2);
        const steps = 6000 + d * 350 + ci * 400;
        await conn.query(
          `INSERT INTO daily_logs (id, client_id, log_date, logged_weight, step_count) VALUES (?, ?, ?, ?, ?)`,
          [dailyLogId, clientId, logDate, weight, steps]
        );

        // 3 workout items that day
        for (let k = 0; k < 3 && wIdx < totalWorkoutSlots; k++, wIdx++) {
          const done = workoutDoneSet.has(wIdx);
          await conn.query(
            `INSERT INTO daily_workout_logs (id, daily_log_id, workout_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)`,
            [uuidv4(), dailyLogId, workoutItemIds[wIdx], done, done ? new Date() : null]
          );
        }

        // 3 meal items that day
        for (let k = 0; k < 3 && mIdx < totalMealSlots; k++, mIdx++) {
          const done = mealDoneSet.has(mIdx);
          await conn.query(
            `INSERT INTO daily_meal_logs (id, daily_log_id, meal_item_id, is_completed, completed_at) VALUES (?, ?, ?, ?, ?)`,
            [uuidv4(), dailyLogId, mealItemIds[mIdx], done, done ? new Date() : null]
          );
        }
      }
    }

    console.log('Seed selesai.');
    console.log('Trainer login: trainer@flowfits.test / password123');
    console.log('Client login : bima@flowfits.test / password123 (dll)');
    const [[{ n }]] = await conn.query('SELECT COUNT(*) n FROM users');
    console.log(`Total users: ${n}`);
  } finally {
    await conn.end();
  }
}

seed().catch((err) => {
  console.error('Seed gagal:', err);
  process.exit(1);
});
