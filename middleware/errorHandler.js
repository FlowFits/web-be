class ApiError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.status = statusCode >= 400 && statusCode < 500 ? 'fail' : 'error';
    this.isOperational = true;

    Error.captureStackTrace(this, this.constructor);
  }
}

const mapKnownError = (err) => {
  // MySQL / MariaDB error codes
  if (err.code === 'ER_DUP_ENTRY') {
    return new ApiError(409, 'Data sudah terdaftar atau duplikat');
  }
  if (err.code === 'ER_NO_REFERENCED_ROW_2' || err.code === 'ER_NO_REFERENCED_ROW') {
    return new ApiError(400, 'Data referensi tidak ditemukan');
  }
  if (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED') {
    return new ApiError(409, 'Data tidak dapat dihapus karena masih digunakan');
  }
  if (err.code === 'ER_DATA_TOO_LONG') {
    return new ApiError(400, 'Input terlalu panjang untuk kolom yang tersedia');
  }
  if (err.code === 'ER_BAD_NULL_ERROR') {
    return new ApiError(400, 'Ada data wajib yang belum diisi');
  }
  if (
    err.code === 'ER_TRUNCATED_WRONG_VALUE'
    || err.code === 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD'
    || err.code === 'WARN_DATA_TRUNCATED'
  ) {
    return new ApiError(400, 'Format nilai input tidak sesuai');
  }
  if (
    err.code === 'ECONNREFUSED'
    || err.code === 'PROTOCOL_CONNECTION_LOST'
    || err.code === 'ETIMEDOUT'
  ) {
    return new ApiError(503, 'Layanan database sedang tidak tersedia, silakan coba lagi nanti');
  }

  // JWT / Auth errors
  if (err.name === 'TokenExpiredError') {
    return new ApiError(401, 'Sesi login telah berakhir, silakan login kembali');
  }
  if (err.name === 'JsonWebTokenError' || err.name === 'NotBeforeError') {
    return new ApiError(401, 'Token autentikasi tidak valid');
  }

  // Express body-parser errors
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return new ApiError(400, 'Format JSON pada request body tidak valid');
  }
  if (err.type === 'entity.too.large') {
    return new ApiError(413, 'Ukuran data yang dikirim terlalu besar');
  }

  return null;
};

const errorHandler = (err, req, res, next) => {
  const isDev = req.app.get('env') === 'development';

  if (err.isOperational) {
    return res.status(err.statusCode || 400).json({
      status: err.status || 'fail',
      message: err.message || 'Permintaan tidak dapat diproses',
      ...(isDev && { stack: err.stack }),
    });
  }

  const mapped = mapKnownError(err);
  if (mapped) {
    return res.status(mapped.statusCode).json({
      status: mapped.status,
      message: mapped.message,
      ...(isDev && { detail: err.message, stack: err.stack }),
    });
  }

  const statusCode = err.statusCode || 500;
  const status = statusCode >= 400 && statusCode < 500 ? 'fail' : 'error';

  if (isDev) {
    return res.status(statusCode).json({
      status,
      message: err.message || 'Terjadi kesalahan pada server',
      stack: err.stack,
    });
  }

  return res.status(statusCode).json({
    status,
    message: statusCode >= 500
      ? 'Terjadi kesalahan pada server, silakan coba lagi nanti'
      : (err.message || 'Permintaan tidak dapat diproses'),
  });
};

module.exports = { ApiError, errorHandler };