const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const userRepository = require('../repositories/UserRepository');
const healthProfileRepository = require('../repositories/HealthProfileRepository');
const otpService = require('./OtpService');
const { ApiError } = require('../middleware/errorHandler');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET wajib diisi di file .env (lihat .env.example)');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1d';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class AuthService {
  // Registrasi mendukung peran TRAINER atau CLIENT (default: CLIENT)
  async register({ email, password, fullName, role = 'CLIENT', emailVerification = false }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(fullName || '').trim();
    const cleanPassword = String(password || '');

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      throw new ApiError(400, 'Format email tidak valid');
    }
    if (!cleanName) {
      throw new ApiError(400, 'fullName wajib diisi');
    }
    if (cleanPassword.length < 6) {
      throw new ApiError(400, 'Password minimal 6 karakter');
    }

    const existing = await userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ApiError(400, 'Email sudah terdaftar');
    }

    const assignedRole = role === 'TRAINER' ? 'TRAINER' : 'CLIENT';
    const passwordHash = await bcrypt.hash(cleanPassword, 10);
    const user = await userRepository.create({
      email: normalizedEmail,
      fullName: cleanName,
      role: assignedRole,
      passwordHash,
      emailVerified: !emailVerification,
    });

    // Mobile memakai alur OTP: akun dibuat, tapi token baru diterbitkan
    // setelah /auth/otp/verify dengan type 'register' berhasil.
    // Tanpa flag ini perilaku lama dipertahankan (langsung dapat token)
    // supaya web-fe tidak rusak.
    if (emailVerification) {
      const otp = await otpService.sendOtp(user.email, 'register');
      return {
        email: user.email,
        otpSent: true,
        emailSent: otp.emailSent,
        expiresIn: otp.expiresIn,
        debugOtp: otp.debugOtp,
        user: { ...this.sanitizeUser(user), hasPersonalization: false },
      };
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return { token, user: { ...this.sanitizeUser(user), hasPersonalization: false } };
  }

  // Terbitkan sesi (token + user) untuk email yang sudah terverifikasi.
  async issueSessionForEmail(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) {
      throw new ApiError(404, 'User dengan email ini tidak ditemukan');
    }

    const verifiedUser = user.email_verified === 0
      ? await userRepository.markEmailVerified(user.id)
      : user;

    const profile = await healthProfileRepository.findByUserId(verifiedUser.id);
    const token = jwt.sign(
      { id: verifiedUser.id, email: verifiedUser.email, role: verifiedUser.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return {
      token,
      user: {
        ...this.sanitizeUser(verifiedUser),
        hasPersonalization: !!profile,
      },
    };
  }

  async login({ email, password }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) {
      throw new ApiError(401, 'Email atau password salah');
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash || '');
    if (!passwordMatch) {
      throw new ApiError(401, 'Email atau password salah');
    }

    if (user.email_verified === 0) {
      throw new ApiError(403, 'Email belum diverifikasi. Silakan verifikasi kode OTP terlebih dahulu');
    }

    const profile = await healthProfileRepository.findByUserId(user.id);

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return {
      token,
      user: {
        ...this.sanitizeUser(user),
        hasPersonalization: !!profile,
      },
    };
  }

  async changePassword(userId, currentPassword, newPassword) {
    if (!currentPassword || !newPassword) {
      throw new ApiError(400, 'currentPassword dan newPassword wajib diisi');
    }
    if (String(newPassword).length < 6) {
      throw new ApiError(400, 'Password baru minimal 6 karakter');
    }

    const user = await userRepository.findById(userId);
    if (!user) {
      throw new ApiError(404, 'User tidak ditemukan');
    }

    const passwordMatch = await bcrypt.compare(currentPassword, user.password_hash || '');
    if (!passwordMatch) {
      throw new ApiError(401, 'Password saat ini salah');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await userRepository.updatePassword(user.id, passwordHash);
    return { message: 'Password berhasil diperbarui' };
  }

  async deleteOwnAccount(userId, password) {
    if (!password) {
      throw new ApiError(400, 'Konfirmasi password wajib diisi untuk menghapus akun');
    }
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new ApiError(404, 'User tidak ditemukan');
    }
    const passwordMatch = await bcrypt.compare(password, user.password_hash || '');
    if (!passwordMatch) {
      throw new ApiError(401, 'Password salah');
    }
    await userRepository.delete(user.id);
    return { message: 'Akun berhasil dihapus' };
  }

  verifyToken(token) {
    try {
      return jwt.verify(token, JWT_SECRET);
    } catch (error) {
      if (error.name === 'TokenExpiredError') {
        throw new ApiError(401, 'Token sudah expired');
      }
      throw new ApiError(401, 'Token tidak valid');
    }
  }

  sanitizeUser(user) {
    const { password_hash, fcm_token, ...safe } = user;
    return safe;
  }
}

module.exports = new AuthService();
