const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  // Hanya percobaan gagal yang dihitung, supaya user sah tidak terkunci.
  max: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 10,
  skipSuccessfulRequests: true,
  message: { status: 'fail', message: 'Terlalu banyak percobaan login, coba lagi dalam 15 menit' },
  standardHeaders: true,
  legacyHeaders: false
});

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 general requests per windowMs
  message: { error: 'Too many requests, please try again after 15 minutes' },
  standardHeaders: true,
  legacyHeaders: false
});

const harshLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30, // limit each IP to 30 requests per minute
  message: { error: 'Too many requests, please try again in a minute' },
  standardHeaders: true,
  legacyHeaders: false
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.OTP_RATE_LIMIT_MAX) || 20,
  message: {
    status: 'fail',
    message: 'Terlalu banyak permintaan OTP, coba lagi dalam 15 menit'
  },
  standardHeaders: true,
  legacyHeaders: false
});

module.exports = { loginLimiter, generalLimiter, harshLimiter, otpLimiter };