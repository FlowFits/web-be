require('dotenv').config();
const express = require('express');
const cors = require('../middleware/cors');
const logger = require('../middleware/logger');
const { generalLimiter } = require('../middleware/rateLimiter');
const { errorHandler, ApiError } = require('../middleware/errorHandler');
const pool = require('./config/database');
const runMigrations = require('./config/migrate');

const app = express();

// Keamanan dasar HTTP & dukungan reverse proxy (Nginx/Cloudflare)
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'false' ? false : 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  next();
});

// 0. Auto-migration (idempotent) — dijalankan sekali saat modul dimuat.
//    Sengaja dipanggil sebelum router dipasang supaya request pertama tidak
//    menabrak tabel/kolom yang belum ada.
//    runMigrations() sudah menangkap errornya sendiri (mis. DB offline) dan
//    hanya mencetak warning, jadi startup tidak pernah gagal karena migration.
const migrationsReady = runMigrations();
app.migrationsReady = migrationsReady;

// 1. CORS (izinkan origin frontend)
app.use(cors);

// 2. Parse JSON body (100kb agar bulk update workout/meal items tidak ditolak)
app.use(express.json({ limit: '100kb' }));

// 3. Logger request
app.use(logger);

// Rate limiting
app.use('/api/', generalLimiter);

// Health check route (cek konektivitas DB)
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', message: 'Server is running', db: 'ok' });
  } catch (err) {
    res.status(503).json({ status: 'error', message: 'Database unavailable', db: 'error' });
  }
});

// 4. Router — auth routes dulu (publik), baru api routes (protected)
app.use('/api/v1/auth', require('../routes/auth'));
app.use('/api/v1/ai', require('../routes/ai'));
app.use('/api/v1', require('../routes/api'));

// 5. Handler 404 (JSON)
app.use((req, res, next) => {
  next(new ApiError(404, `Route ${req.originalUrl} not found`));
});

// 6. Error handler 4 parameter (paling akhir)
app.use(errorHandler);

const PORT = process.env.PORT || 5000;
const HOST = process.env.HOST || '0.0.0.0';

if (require.main === module) {
  // Tunggu auto-migration selesai dulu supaya request pertama tidak
  // menabrak tabel/kolom yang baru dibuat. migrationsReady tidak pernah
  // reject (error sudah ditangkap di dalam runMigrations).
  migrationsReady
    .catch(() => {})
    .finally(() => {
      app.listen(PORT, HOST, () => {
        console.log(`Server running on http://${HOST}:${PORT}`);

        // Scheduler publish/lock/report weekly plan. Tidak jalan saat app
        // di-import oleh test (require.main !== module).
        const { startWeeklyPlanScheduler } = require('./jobs/weeklyPlanScheduler');
        startWeeklyPlanScheduler();
      });
    });
}

module.exports = app;