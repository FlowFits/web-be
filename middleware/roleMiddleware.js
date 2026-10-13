const User = require('../models/User');

const verifyRole = (...allowedRoles) => {
  return async (req, res, next) => {
    try {
      const userId = req.user?.id;
      
      if (!userId) {
        return res.status(401).json({
          status: 'fail',
          message: 'Authentication required'
        });
      }

      // Fetch user from database to get current role
      // In a real app, you'd query the DB
      // For now, we'll check req.user.role which should be set by auth middleware
      const userRole = req.user.role;

      if (!allowedRoles.includes(userRole)) {
        return res.status(403).json({
          status: 'fail',
          message: `Access denied. Required roles: ${allowedRoles.join(', ')}`
        });
      }

      next();
    } catch (error) {
      next(error);
    }
  };
};

const isTrainer = verifyRole('TRAINER');
const isClient = verifyRole('CLIENT');
const isTrainerOrClient = verifyRole('TRAINER', 'CLIENT');

module.exports = { isTrainer, isClient, verifyRole, isTrainerOrClient };