require('dotenv').config();

const express = require('express');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
const cors = require('../middleware/cors');
const logger = require('../middleware/logger');
const { generalLimiter } = require('../middleware/rateLimiter');
const { errorHandler, ApiError } = require('../middleware/errorHandler');
const runMigrations = require('./config/migrate');

const app = express();

// 0. Auto-migration (idempotent) — dijalankan sekali saat modul dimuat.
//    Sengaja dipanggil sebelum router dipasang supaya request pertama tidak
//    menabrak tabel/kolom yang belum ada.
//    runMigrations() sudah menangkap errornya sendiri (mis. DB offline) dan
//    hanya mencetak warning, jadi startup tidak pernah gagal karena migration.
const migrationsReady = runMigrations();
app.migrationsReady = migrationsReady;

// 1. Trust proxy (agar rate limiter & IP tracking akurat di balik reverse proxy)
app.set('trust proxy', 1);

// 2. CORS (izinkan origin frontend)
app.use(cors);

// 3. Parse JSON body
app.use(express.json({ limit: '10kb' }));

// 4. Logger request
app.use(logger);

// Health check route (sebelum rate limiter agar health probe tidak pernah terblokir)
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// Swagger API Docs (sebelum rate limiter agar aset UI tidak terblokir)
app.get('/api-docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});
app.use(
  '/api-docs',
  swaggerUi.serve,
  swaggerUi.setup(swaggerSpec, {
    explorer: true,
    customSiteTitle: 'FlowFits API Docs',
  })
);

// Rate limiting
app.use('/api/', generalLimiter);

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
        console.log(`Swagger docs available at http://${HOST}:${PORT}/api-docs`);

        // Scheduler publish/lock/report weekly plan. Tidak jalan saat app
        // di-import oleh test (require.main !== module).
        const { startWeeklyPlanScheduler } = require('./jobs/weeklyPlanScheduler');
        startWeeklyPlanScheduler();
      });
    });
}

module.exports = app;