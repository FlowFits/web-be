const mysql = require('mysql2/promise');
const { AsyncLocalStorage } = require('node:async_hooks');
require('dotenv').config();

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'fitness_app',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  charset: 'utf8mb4',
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

    const holder = transactionStorage.getStore() || target;
    const value = Reflect.get(holder, prop, holder);
    return typeof value === 'function' ? value.bind(holder) : value;
  },
});

module.exports = db;
