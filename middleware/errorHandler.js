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

  if (err.code === '23505' || err.code === 'ER_DUP_ENTRY') {
    err = new ApiError(409, err.detail || 'Data duplikat sudah terdaftar');
  } else if (err.code === '23503' || err.code === 'ER_NO_REFERENCED_ROW_2') {
    err = new ApiError(400, 'Data relasi terkait tidak ditemukan');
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
    message: err.isOperational ? err.message : 'Internal Server Error'
  });
};

module.exports = { ApiError, errorHandler };