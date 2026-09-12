class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.status = statusCode >= 400 && statusCode < 500 ? 'fail' : 'error';
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

class DatabaseError extends Error {
  constructor(message) {
    super(message);
    this.statusCode = 500;
    this.status = 'error';
    this.isOperational = false;
  }
}

const errorHandler = (err, req, res, next) => {
  err.statusCode = err.statusCode || 500;
  err.status = err.status || 'error';
  err.message = err.message || 'Internal Server Error';

  if (err.isOperational) {
    return res.status(err.statusCode).json({
      status: err.status,
      message: err.message,
      ...(req.app.get('env') === 'development' && { stack: err.stack })
    });
  }

  if (err.code === '23505') {
    err = new ApiError(400, err.detail || 'Duplicate entry');
  } else if (err.code === '23503') {
    err = new ApiError(400, 'Related record not found');
  }

  if (req.app.get('env') === 'development') {
    return res.status(err.statusCode).json({
      status: err.status,
      error: err,
      message: err.message,
      stack: err.stack
    });
  }

  return res.status(err.statusCode).json({
    status: err.status,
    message: err.message || 'Internal Server Error'
  });
};

module.exports = { ApiError, errorHandler };