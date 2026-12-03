const express = require('express');
const router = express.Router();
const authService = require('../services/AuthService');
const userService = require('../services/UserService');
const otpService = require('../services/OtpService');
const healthProfileRepository = require('../repositories/HealthProfileRepository');
const authMiddleware = require('../middleware/authMiddleware');
const { loginLimiter, registerLimiter, otpLimiter } = require('../middleware/rateLimiter');
const { ApiError } = require('../middleware/errorHandler');

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

const success = (res, message, data = null, statusCode = 200) =>
  res.status(statusCode).json({ status: 'success', message, data });

// REGISTER (mendukung peran TRAINER dan CLIENT)
router.post('/register', registerLimiter, asyncHandler(async (req, res) => {
  const { email, password, fullName, role, emailVerification } = req.body;
  if (!email || !password || !fullName) {
    throw new ApiError(400, 'email, password, dan fullName wajib diisi');
  }
  const result = await authService.register({
    email,
    password,
    fullName,
    role,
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
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  const user = await userService.getById(req.user.id);
  const profile = await healthProfileRepository.findByUserId(req.user.id);
  success(res, 'User data berhasil diambil', {
    user: {
      ...user,
      hasPersonalization: !!profile,
    },
  });
}));

// CHANGE PASSWORD (authenticated)
router.post('/change-password', authMiddleware, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const result = await authService.changePassword(req.user.id, currentPassword, newPassword);
  success(res, result.message);
}));

// DELETE OWN ACCOUNT (authenticated + password confirmation)
router.delete('/account', authMiddleware, asyncHandler(async (req, res) => {
  const { password } = req.body || {};
  const result = await authService.deleteOwnAccount(req.user.id, password);
  success(res, result.message);
}));

// LOGOUT
router.post('/logout', (req, res) => {
  success(res, 'Logout berhasil');
});

module.exports = router;
