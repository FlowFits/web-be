const { ApiError } = require('./errorHandler');

// req.user diisi authMiddleware dari DB, jadi role selalu data terbaru.
const verifyRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(new ApiError(401, 'Authentication required'));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      new ApiError(403, `Akses ditolak. Role yang diizinkan: ${allowedRoles.join(', ')}`)
    );
  }

  next();
};

const isAdmin = verifyRole('ADMIN');
const isTrainer = verifyRole('TRAINER');
const isClient = verifyRole('CLIENT');
const isAdminOrTrainer = verifyRole('ADMIN', 'TRAINER');
const isTrainerOrClient = verifyRole('TRAINER', 'CLIENT');

module.exports = {
  verifyRole,
  isAdmin,
  isTrainer,
  isClient,
  isAdminOrTrainer,
  isTrainerOrClient,
};
