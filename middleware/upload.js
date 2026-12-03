const multer = require('multer');
const { ApiError } = require('./errorHandler');

const MAX_BYTES = (() => {
  const value = Number(process.env.AVATAR_MAX_BYTES);
  return Number.isFinite(value) && value > 0 ? value : 2 * 1024 * 1024;
})();

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_MIME.has(file.mimetype)) {
      return cb(new ApiError(400, 'Format avatar harus JPEG, PNG, atau WebP'));
    }
    cb(null, true);
  },
});

// Bungkus multer supaya error ukuran/format jadi 400, bukan 500.
function singleAvatar(req, res, next) {
  upload.single('avatar')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        const maxMb = Math.round((MAX_BYTES / (1024 * 1024)) * 10) / 10;
        return next(new ApiError(400, `Ukuran avatar maksimal ${maxMb}MB`));
      }
      return next(new ApiError(400, `Upload avatar gagal: ${err.message}`));
    }
    return next(err);
  });
}

module.exports = { singleAvatar, MAX_BYTES };
