const express = require('express');
const router = express.Router();
const authService = require('../services/AuthService');
const userService = require('../services/UserService');
const otpService = require('../services/OtpService');
const trainerInviteService = require('../services/TrainerInviteService');
const healthProfileRepository = require('../repositories/HealthProfileRepository');
const { loginLimiter, registerLimiter, otpLimiter } = require('../middleware/rateLimiter');
const { ApiError } = require('../middleware/errorHandler');

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const success = (res, message, data = null, statusCode = 200) =>
  res.status(statusCode).json({ status: 'success', message, data });

// Ambil token dari header Authorization: Bearer <token>
const getBearerToken = (req) => {
  const authHeader = req.headers.authorization;
  if (!authHeader) throw new ApiError(401, 'Token tidak ditemukan');

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    throw new ApiError(401, 'Format token tidak valid');
  }
  return parts[1];
};

// REGISTER (mendukung peran TRAINER dan CLIENT)
router.post('/register', registerLimiter, asyncHandler(async (req, res) => {
  const { email, password, fullName, role, emailVerification, trainerCode } = req.body;
  if (!email || !password || !fullName) {
    throw new ApiError(400, 'email, password, dan fullName wajib diisi');
  }
  const result = await authService.register({
    email,
    password,
    fullName,
    role,
    trainerCode,
    // Mobile mengirim true supaya token baru terbit setelah OTP diverifikasi.
    emailVerification: emailVerification === true,
  });
  success(res, 'Register berhasil', result, 201);
}));

// LOGIN
router.post('/login', loginLimiter, asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    throw new ApiError(400, 'Email dan password wajib diisi');
  }
  const result = await authService.login({ email, password });
  success(res, 'Login berhasil', result);
}));

// OTP: SEND
router.post('/otp/send', otpLimiter, asyncHandler(async (req, res) => {
  const { email, type = 'forget-password' } = req.body;
  const result = await otpService.sendOtp(email, type);
  success(res, 'Kode OTP berhasil dikirim', result);
}));

// OTP: VERIFY
router.post('/otp/verify', otpLimiter, asyncHandler(async (req, res) => {
  const { email, otp, type = 'forget-password' } = req.body;

  // OTP register: setelah valid, kode dihapus dan token sesi diterbitkan
  // supaya mobile bisa langsung masuk tanpa login ulang.
  if (type === 'register') {
    await otpService.verifyOtp(email, otp, 'register', { consume: true });
    const session = await authService.issueSessionForEmail(email);
    success(res, 'Email berhasil diverifikasi', session);
    return;
  }

  const result = await otpService.verifyOtp(email, otp, type);
  success(res, 'Kode OTP valid', result);
}));

// RESET PASSWORD
router.post('/reset-password', otpLimiter, asyncHandler(async (req, res) => {
  const { email, otp, newPassword } = req.body;
  const result = await otpService.resetPassword(email, otp, newPassword);
  success(res, 'Password berhasil direset', result);
}));

// GET CURRENT USER
router.get('/me', asyncHandler(async (req, res) => {
  const token = getBearerToken(req);
  const decoded = authService.verifyToken(token);
  const user = await userService.getById(decoded.id);
  const profile = await healthProfileRepository.findByUserId(decoded.id);
  const trainerCode =
    user.role === 'TRAINER'
      ? await trainerInviteService.ensureTrainerCode(user.id)
      : null;

  success(res, 'User data berhasil diambil', {
    user: {
      ...user,
      trainerCode,
      hasPersonalization: !!profile,
    },
  });
}));

// LOGOUT
router.post('/logout', (req, res) => {
  success(res, 'Logout berhasil');
});

module.exports = router;
