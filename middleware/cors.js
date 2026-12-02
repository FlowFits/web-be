const cors = require('cors');
const { ApiError } = require('./errorHandler');

const DEFAULT_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://www.flowfits.web.id',
  'https://flowfits.web.id',
];

const allowedOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const whitelist = allowedOrigins.length > 0 ? allowedOrigins : DEFAULT_ORIGINS;

const corsOptions = {
  origin: function (origin, callback) {
    // Request tanpa Origin (mobile app, curl, server-to-server) tetap diizinkan.
    if (!origin) return callback(null, true);

    if (whitelist.includes(origin)) return callback(null, true);

    return callback(new ApiError(403, `Origin ${origin} tidak diizinkan`));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-access-token'],
  credentials: true,
  optionsSuccessStatus: 200,
};

module.exports = cors(corsOptions);
