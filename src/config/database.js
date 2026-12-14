const mysql = require('mysql2/promise');
const { AsyncLocalStorage } = require('node:async_hooks');
require('dotenv').config();

function parseDbUrl(rawUrl) {
  if (!rawUrl) return {};
  try {
    const u = new URL(rawUrl);
    return {
      host: u.hostname || undefined,
      port: u.port ? Number(u.port) : undefined,
      user: u.username ? decodeURIComponent(u.username) : undefined,
      password: u.password ? decodeURIComponent(u.password) : undefined,
      database: u.pathname ? u.pathname.replace(/^\//, '') || undefined : undefined,
    };
  } catch {
    return {};
  }
}

function getDbConfig(overrides = {}) {
  const fromUrl = parseDbUrl(process.env.DATABASE_URL || process.env.MYSQL_URL);
  return {
    host: process.env.DB_HOST || process.env.MYSQLHOST || fromUrl.host || 'localhost',
    port: Number(process.env.DB_PORT || process.env.MYSQLPORT || fromUrl.port || 3306),
    user: process.env.DB_USER || process.env.MYSQLUSER || fromUrl.user || 'root',
    password:
      process.env.DB_PASSWORD ??
      process.env.MYSQLPASSWORD ??
      fromUrl.password ??
      '',
    database:
      process.env.DB_NAME ||
      process.env.MYSQLDATABASE ||
      fromUrl.database ||
      'fitness_app',
    charset: 'utf8mb4',
    ...overrides,
  };
}

const pool = mysql.createPool({
  ...getDbConfig(),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  // Kolom DATE dikembalikan sebagai string "YYYY-MM-DD", bukan Date object.
  // Tanpa ini, JSON.stringify mengubah DATE menjadi ISO UTC dan bisa mundur
  // satu hari untuk timezone positif (mis. WIB UTC+7).
  dateStrings: ['DATE'],
  // MySQL mengembalikan kolom DECIMAL/NUMERIC sebagai string secara default.
  // Client (mobile & web) memperlakukannya sebagai angka, jadi konversi di sini
  // supaya JSON API konsisten: number, bukan "70.00".
  decimalNumbers: true,
});

// Semua repository memakai `pool.execute`. Saat berada di dalam withTransaction,
// proxy mengarahkan query ke connection transaksi yang sama.
const transactionStorage = new AsyncLocalStorage();

async function withTransaction(fn) {
  const active = transactionStorage.getStore();
  if (active) return fn(active);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await transactionStorage.run(connection, () => fn(connection));
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // rollback gagal; error asli tetap dilempar
    }
    throw error;
  } finally {
    connection.release();
  }
}

function getExecutor() {
  return transactionStorage.getStore() || pool;
}

const db = new Proxy(pool, {
  get(target, prop) {
    if (prop === 'withTransaction') return withTransaction;
    if (prop === 'getExecutor') return getExecutor;
    if (prop === 'getDbConfig') return getDbConfig;

    const holder = transactionStorage.getStore() || target;
    const value = Reflect.get(holder, prop, holder);
    return typeof value === 'function' ? value.bind(holder) : value;
  },
});

module.exports = db;
