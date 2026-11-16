const crypto = require('crypto');
const bcrypt = require('bcrypt');
const userRepository = require('../repositories/UserRepository');
const otpRepository = require('../repositories/OtpRepository');
const { sendOtpEmail } = require('./MailService');
const { ApiError } = require('../middleware/errorHandler');

const OTP_TTL_SECONDS = Number(process.env.OTP_TTL_SECONDS) || 600;
const OTP_MAX_ATTEMPTS = Number(process.env.OTP_MAX_ATTEMPTS) || 5;
const OTP_RESEND_COOLDOWN_SECONDS =
  Number(process.env.OTP_RESEND_COOLDOWN_SECONDS) || 60;
const OTP_PEPPER =
  process.env.OTP_PEPPER || process.env.JWT_SECRET || 'flowfits-otp-dev';

const ALLOWED_TYPES = new Set(['forget-password', 'register']);
const lastSentAt = new Map();
const failedAttempts = new Map();

const normalizeType = (type) =>
  ALLOWED_TYPES.has(type) ? type : 'forget-password';

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const otpKey = (email, type) =>
  `${normalizeType(type)}:${normalizeEmail(email)}`;

const hashCode = (code) =>
  crypto
    .createHash('sha256')
    .update(`${String(code).trim()}:${OTP_PEPPER}`)
    .digest('hex');

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

class OtpService {
  async sendOtp(email, type = 'forget-password') {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail) throw new ApiError(400, 'Email wajib diisi');

    const normalizedType = normalizeType(type);
    const key = otpKey(normalizedEmail, normalizedType);
    const cooldownMs = OTP_RESEND_COOLDOWN_SECONDS * 1000;
    const lastSent = lastSentAt.get(key) || 0;
    const elapsed = Date.now() - lastSent;

    if (lastSent && elapsed < cooldownMs) {
      const waitSeconds = Math.ceil((cooldownMs - elapsed) / 1000);
      throw new ApiError(
        429,
        `Tunggu ${waitSeconds} detik sebelum meminta kode lagi`
      );
    }

    const user = await userRepository.findByEmail(normalizedEmail);

    // Jangan bocorkan apakah email terdaftar atau tidak.
    if (!user) {
      return { email: normalizedEmail, expiresIn: OTP_TTL_SECONDS };
    }

    const code = String(crypto.randomInt(100000, 1000000));
    const expiresAt = new Date(Date.now() + OTP_TTL_SECONDS * 1000);

    await otpRepository.save({
      identifier: key,
      value: hashCode(code),
      expiresAt,
    });

    failedAttempts.delete(key);

    const useConsole =
      process.env.OTP_MODE === 'console' || !process.env.SMTP_APP_PASSWORD;

    if (useConsole) {
      if (process.env.NODE_ENV === 'production') {
        throw new ApiError(500, 'Pengiriman OTP belum dikonfigurasi');
      }

      console.log(`[OTP:${normalizedType}] ${normalizedEmail} -> ${code}`);
    } else {
      try {
        await sendOtpEmail(normalizedEmail, code, {
          expiresInMinutes: Math.ceil(OTP_TTL_SECONDS / 60),
        });
      } catch (error) {
        await otpRepository.invalidate(key);
        console.error(
          `[OTP] Gagal mengirim email ke ${normalizedEmail}:`,
          error.message
        );
        throw new ApiError(502, 'Gagal mengirim kode OTP');
      }
    }

    lastSentAt.set(key, Date.now());

    return {
      email: normalizedEmail,
      expiresIn: OTP_TTL_SECONDS,
      ...(useConsole && process.env.NODE_ENV !== 'production'
        ? { debugOtp: code }
        : {}),
    };
  }

  async verifyOtp(email, otp, type = 'forget-password') {
    const normalizedEmail = normalizeEmail(email);
    if (!normalizedEmail || !otp) {
      throw new ApiError(400, 'Email dan kode OTP wajib diisi');
    }

    const key = otpKey(normalizedEmail, type);
    const attempts = failedAttempts.get(key) || 0;

    if (attempts >= OTP_MAX_ATTEMPTS) {
      await otpRepository.invalidate(key);
      throw new ApiError(
        429,
        'Terlalu banyak percobaan. Minta kode OTP baru.'
      );
    }

    const record = await otpRepository.findActive(key);
    if (!record) {
      throw new ApiError(400, 'Kode OTP tidak valid atau telah kedaluwarsa');
    }

    if (new Date(record.expires_at).getTime() < Date.now()) {
      await otpRepository.invalidate(key);
      throw new ApiError(400, 'Kode OTP sudah kedaluwarsa');
    }

    if (!safeEqual(hashCode(otp), record.value)) {
      const nextAttempts = attempts + 1;
      failedAttempts.set(key, nextAttempts);

      if (nextAttempts >= OTP_MAX_ATTEMPTS) {
        await otpRepository.invalidate(key);
        failedAttempts.delete(key);
        throw new ApiError(
          429,
          'Terlalu banyak percobaan. Minta kode OTP baru.'
        );
      }

      throw new ApiError(400, 'Kode OTP salah');
    }

    await otpRepository.invalidate(key);
    failedAttempts.delete(key);
    lastSentAt.delete(key);

    return { valid: true };
  }

  async resetPassword(email, otp, newPassword) {
    if (!email || !otp || !newPassword) {
      throw new ApiError(400, 'Email, OTP, dan password baru wajib diisi');
    }

    if (newPassword.length < 8) {
      throw new ApiError(400, 'Password minimal 8 karakter');
    }

    await this.verifyOtp(email, otp, 'forget-password');

    const normalizedEmail = normalizeEmail(email);
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await userRepository.updatePassword(user.id, passwordHash);

    await otpRepository.invalidate(otpKey(normalizedEmail, 'forget-password'));
    failedAttempts.delete(otpKey(normalizedEmail, 'forget-password'));
    lastSentAt.delete(otpKey(normalizedEmail, 'forget-password'));

    return { message: 'Password berhasil direset' };
  }
}

module.exports = new OtpService();
