const crypto = require('crypto');
const bcrypt = require('bcrypt');
const userRepository = require('../repositories/UserRepository');
const otpRepository = require('../repositories/OtpRepository');
const { recentOtps } = require('../src/config/otpCache');
const { ApiError } = require('../middleware/errorHandler');

class OtpService {
  async sendOtp(email, type = 'forget-password') {
    if (!email) throw new ApiError(400, 'Email wajib diisi');
    const normalizedEmail = email.trim().toLowerCase();

    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) {
      throw new ApiError(404, 'User dengan email ini tidak ditemukan');
    }

    // Generate 6-digit numeric OTP code
    const otp = crypto.randomInt(100000, 999999).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Save to database
    await otpRepository.save({
      identifier: normalizedEmail,
      value: otp,
      expiresAt,
    });

    // Save to memory cache for quick dev/test lookup
    recentOtps.set(normalizedEmail, {
      otp,
      type,
      expiresAt: expiresAt.getTime(),
    });

    console.log(`[Better-Auth OTP] ${type} sent to ${normalizedEmail}: ${otp}`);

    return {
      email: normalizedEmail,
      expiresIn: 600,
      debugOtp: process.env.NODE_ENV !== 'production' ? otp : undefined,
    };
  }

  async verifyOtp(email, otp, type = 'forget-password') {
    if (!email || !otp) {
      throw new ApiError(400, 'Email dan kode OTP wajib diisi');
    }
    const normalizedEmail = email.trim().toLowerCase();
    const cleanOtp = String(otp).trim();

    // Check memory cache first (useful for test/dev)
    const cached = recentOtps.get(normalizedEmail);
    const isMemoryValid = cached && cached.otp === cleanOtp && cached.expiresAt > Date.now();

    // Check database
    const dbRecord = await otpRepository.findValid(normalizedEmail, cleanOtp);

    if (!isMemoryValid && !dbRecord) {
      throw new ApiError(400, 'Kode OTP tidak valid atau telah kedaluwarsa');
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

