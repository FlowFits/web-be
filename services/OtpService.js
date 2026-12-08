const crypto = require('crypto');
const bcrypt = require('bcrypt');
const userRepository = require('../repositories/UserRepository');
const otpRepository = require('../repositories/OtpRepository');
const mailService = require('./MailService');
const { recentOtps } = require('../src/config/otpCache');
const { ApiError } = require('../middleware/errorHandler');

/// Mode pengiriman OTP:
/// - `console` (default): kode hanya ditulis ke log server. Dipakai untuk
///   demo lokal dan seluruh skrip test supaya tidak butuh SMTP.
/// - `email`: kode dikirim lewat SMTP. Kalau pengiriman gagal, registrasi
///   tetap berhasil dan response membawa `emailSent: false` supaya mobile
///   bisa menampilkan peringatan serta tombol kirim ulang.
function otpMode() {
  return (process.env.OTP_MODE || 'console').trim().toLowerCase();
}

function otpTtlSeconds() {
  const value = Number(process.env.OTP_TTL_SECONDS);
  return Number.isFinite(value) && value > 0 ? value : 600;
}

function otpResendCooldownSeconds() {
  if (process.env.NODE_ENV === 'test') return 0;
  const value = Number(process.env.OTP_RESEND_COOLDOWN_SECONDS);
  if (Number.isFinite(value) && value >= 0) return value;
  return otpMode() === 'email' ? 60 : 0;
}

function otpMaxAttempts() {
  const value = Number(process.env.OTP_MAX_ATTEMPTS);
  return Number.isFinite(value) && value > 0 ? value : 5;
}

const failedAttempts = new Map();
class OtpService {
  async sendOtp(email, type = 'forget-password') {
    if (!email) throw new ApiError(400, 'Email wajib diisi');
    const normalizedEmail = email.trim().toLowerCase();

    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) {
      throw new ApiError(404, 'User dengan email ini tidak ditemukan');
    }

    const cooldownSeconds = otpResendCooldownSeconds();
    const existingCache = recentOtps.get(normalizedEmail);
    if (
      cooldownSeconds > 0 &&
      existingCache &&
      existingCache.type === type &&
      existingCache.sentAt &&
      Date.now() - existingCache.sentAt < cooldownSeconds * 1000
    ) {
      const remaining = Math.ceil(
        (cooldownSeconds * 1000 - (Date.now() - existingCache.sentAt)) / 1000
      );
      throw new ApiError(
        429,
        `Tunggu ${remaining} detik sebelum meminta kode OTP baru`
      );
    }

    // Generate 6-digit numeric OTP code
    const otp = crypto.randomInt(100000, 999999).toString();
    const ttlSeconds = otpTtlSeconds();
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    // Save to database
    await otpRepository.save({
      identifier: normalizedEmail,
      value: otp,
      expiresAt,
      type,
    });

    // Save to memory cache for quick dev/test lookup & cooldown/attempt tracking
    recentOtps.set(normalizedEmail, {
      otp,
      type,
      expiresAt: expiresAt.getTime(),
      sentAt: Date.now(),
      attempts: 0,
    });
    failedAttempts.delete(normalizedEmail);

    const mode = otpMode();
    let emailSent = false;

    if (mode === 'email') {
      try {
        await mailService.sendOtpEmail(normalizedEmail, otp, {
          expiresInMinutes: Math.max(1, Math.round(ttlSeconds / 60)),
          type,
        });
        emailSent = true;
      } catch (error) {
        // Jangan gagalkan registrasi hanya karena SMTP bermasalah.
        // Mobile akan menampilkan peringatan dan bisa kirim ulang.
        console.error(
          `[Better-Auth OTP] Gagal mengirim email ${type} ke ${normalizedEmail}: ${error.message}`
        );
      }
    } else {
      console.log(`[Better-Auth OTP] ${type} sent to ${normalizedEmail}: ${otp}`);
    }

    return {
      email: normalizedEmail,
      expiresIn: ttlSeconds,
      emailSent,
      debugOtp: mode === 'console' && process.env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  /// Verifikasi OTP. `consume` menghapus kode setelah valid supaya
  /// tidak bisa dipakai ulang (dipakai untuk OTP register).
  async verifyOtp(email, otp, type = 'forget-password', { consume = false } = {}) {
    if (!email || !otp) {
      throw new ApiError(400, 'Email dan kode OTP wajib diisi');
    }
    const normalizedEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    // Check memory cache first (useful for test/dev).
    // `type` ikut dicocokkan supaya OTP register tidak bisa dipakai
    // untuk reset password dan sebaliknya.
    const cached = recentOtps.get(normalizedEmail);
    const isMemoryValid =
      cached &&
      cached.otp === cleanOtp &&
      cached.type === type &&
      cached.expiresAt > Date.now();

    const maxAttempts = otpMaxAttempts();
    if (cached && cached.type === type && (cached.attempts || 0) >= maxAttempts) {
      await otpRepository.invalidate(normalizedEmail);
      recentOtps.delete(normalizedEmail);
      throw new ApiError(
        429,
        'Terlalu banyak percobaan OTP gagal. Silakan minta kode OTP baru.'
      );
    }

    // Check database
    const dbRecord = await otpRepository.findValid(normalizedEmail, cleanOtp, type);

    if (!isMemoryValid && !dbRecord) {
      const attempts = (failedAttempts.get(normalizedEmail) || 0) + 1;
      failedAttempts.set(normalizedEmail, attempts);
      if (cached && cached.type === type) {
        cached.attempts = attempts;
      }
      if (attempts >= maxAttempts) {
        await otpRepository.invalidate(normalizedEmail);
        recentOtps.delete(normalizedEmail);
        failedAttempts.delete(normalizedEmail);
        throw new ApiError(
          429,
          'Terlalu banyak percobaan OTP gagal. Silakan minta kode OTP baru.'
        );
      }
      throw new ApiError(400, 'Kode OTP tidak valid atau telah kedaluwarsa');
    }

    failedAttempts.delete(normalizedEmail);

    if (consume) {
      await otpRepository.invalidate(normalizedEmail);
      recentOtps.delete(normalizedEmail);
    }

    return { valid: true };
  }

  async resetPassword(email, otp, newPassword) {
    if (!email || !otp || !newPassword) {
      throw new ApiError(400, 'Email, OTP, dan password baru wajib diisi');
    }
    if (newPassword.length < 6) {
      throw new ApiError(400, 'Password minimal 6 karakter');
    }

    await this.verifyOtp(email, otp, 'forget-password');

    const normalizedEmail = email.trim().toLowerCase();
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await userRepository.updatePassword(user.id, passwordHash);

    // Invalidate OTP
    await otpRepository.invalidate(normalizedEmail);
    recentOtps.delete(normalizedEmail);

    return { message: 'Password berhasil direset' };
  }
}

module.exports = new OtpService();

