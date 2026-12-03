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
  max: Number(process.env.GENERAL_RATE_LIMIT_MAX) || 100,
  message: { status: 'fail', message: 'Terlalu banyak permintaan, coba lagi dalam 15 menit' },
  standardHeaders: true,
  legacyHeaders: false
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.REGISTER_RATE_LIMIT_MAX) || 20,
  message: { status: 'fail', message: 'Terlalu banyak percobaan registrasi, coba lagi dalam 15 menit' },
  standardHeaders: true,
  legacyHeaders: false
});

const aiEstimateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: Number(process.env.AI_ESTIMATE_RATE_LIMIT_MAX) || 15,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : 'anon'),
  message: { status: 'fail', message: 'Terlalu banyak permintaan estimasi makanan, coba lagi dalam 1 menit' },
  standardHeaders: true,
  legacyHeaders: false,
});

const aiGenerateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.AI_GENERATE_RATE_LIMIT_MAX) || 5,
  keyGenerator: (req) => (req.user?.id ? `user:${req.user.id}` : 'anon'),
  message: { status: 'fail', message: 'Terlalu banyak permintaan generate plan AI, coba lagi dalam 15 menit' },
  standardHeaders: true,
  legacyHeaders: false,
});

const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.OTP_RATE_LIMIT_MAX) || 15,
  message: { status: 'fail', message: 'Terlalu banyak permintaan OTP, coba lagi dalam 15 menit' },
  standardHeaders: true,
  legacyHeaders: false,
});

module.exports = { loginLimiter, registerLimiter, generalLimiter, aiEstimateLimiter, aiGenerateLimiter, otpLimiter };