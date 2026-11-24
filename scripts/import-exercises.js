require('dotenv').config();

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const SQL_FILE = path.join(
  __dirname,
  '..',
  'data',
  'workouts',
  'exercises_master.sql'
);

async function run() {
  if (!fs.existsSync(SQL_FILE)) {
    throw new Error(`File katalog tidak ditemukan: ${SQL_FILE}`);
  }

  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'fitness_app',
    multipleStatements: true,
  });

  try {
    const raw = fs.readFileSync(SQL_FILE, 'utf8');

    // File dataset memakai `USE fitness_app;`. Koneksi sudah memilih database
    // dari env, jadi baris tersebut dibuang agar aman di CI.
    const sql = raw.replace(/^\s*USE\s+[^;]+;\s*$/gim, '');

    await connection.query(sql);

    const [[row]] = await connection.query(
      'SELECT COUNT(*) AS total FROM exercises'
    );
    console.log(`Import katalog selesai. Total exercises: ${row.total}`);
  } finally {
    await connection.end();
  }
}

run().catch((error) => {
  console.error('Import katalog gagal:', error.message);
  process.exit(1);
});
