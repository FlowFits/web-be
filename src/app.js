const express = require('express');
const cors = require('../middleware/cors');
const logger = require('../middleware/logger');
const { generalLimiter } = require('../middleware/rateLimiter');
const { errorHandler, ApiError } = require('../middleware/errorHandler');

const app = express();

// 1. CORS (izinkan origin frontend)
app.use(cors);

// 2. Parse JSON body
app.use(express.json({ limit: '10kb' }));

// 3. Logger request
app.use(logger);

// Rate limiting
app.use('/api/', generalLimiter);

// Health check route
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Server is running' });
});

// 4. Router — auth routes dulu (publik), baru api routes (protected)
app.use('/api/v1/auth', require('../routes/auth'));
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
  app.listen(PORT, HOST, () => {
    console.log(`Server running on http://${HOST}:${PORT}`);
  });
}

module.exports = app;
