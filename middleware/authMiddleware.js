const jwt = require('jsonwebtoken');
const { ApiError } = require('./errorHandler');
const userRepository = require('../repositories/UserRepository');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET wajib diisi di file .env (lihat .env.example)');

const authMiddleware = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) throw new ApiError(401, 'Token tidak ditemukan');

    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      throw new ApiError(401, 'Format token tidak valid');
    }

    const decoded = jwt.verify(parts[1], JWT_SECRET);
    const user = await userRepository.findById(decoded.id);
    if (!user) throw new ApiError(401, 'User tidak ditemukan');

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      fullName: user.full_name,
    };

    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') return next(new ApiError(401, 'Token tidak valid'));
    if (error.name === 'TokenExpiredError') return next(new ApiError(401, 'Token sudah expired'));
    next(error);
  }
};

module.exports = authMiddleware;
