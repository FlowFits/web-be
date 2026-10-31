const express = require('express');
const router = express.Router();
const authService = require('../services/AuthService');
const userService = require('../services/UserService');
const { loginLimiter } = require('../middleware/rateLimiter');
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

// REGISTER
router.post('/register', asyncHandler(async (req, res) => {
  const { email, password, fullName } = req.body;
  if (!email || !password || !fullName) {
    throw new ApiError(400, 'email, password, dan fullName wajib diisi');
  }
  // Role tidak boleh dari body. Registrasi publik selalu CLIENT.
  const result = await authService.register({ email, password, fullName });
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

// GET CURRENT USER
router.get('/me', asyncHandler(async (req, res) => {
  const token = getBearerToken(req);
  const decoded = authService.verifyToken(token);
  const user = await userService.getById(decoded.id);
  success(res, 'User data berhasil diambil', { user });
}));

// LOGOUT
router.post('/logout', (req, res) => {
  success(res, 'Logout berhasil');
});

module.exports = router;
