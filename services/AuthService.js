const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const userRepository = require('../repositories/UserRepository');
const healthProfileRepository = require('../repositories/HealthProfileRepository');
const otpService = require('./OtpService');
const { ApiError } = require('../middleware/errorHandler');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET wajib diisi di file .env (lihat .env.example)');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '30d';

class AuthService {
  // Registrasi mendukung peran TRAINER atau CLIENT (default: CLIENT).
  // allowAdmin hanya dipakai oleh endpoint admin (POST /users), tidak pernah dari registrasi publik.
  async register({ email, password, fullName, role = 'CLIENT', emailVerification = false, trainerCode = null, allowAdmin = false }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const cleanFullName = String(fullName || '').trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new ApiError(400, 'Format email tidak valid');
    }
    if (cleanFullName.length < 2) {
      throw new ApiError(400, 'Nama lengkap minimal 2 karakter');
    }
    if (String(password || '').length < 6) {
      throw new ApiError(400, 'Password minimal 6 karakter');
    }

    const existing = await userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ApiError(400, 'Email sudah terdaftar');
    }

    const assignedRole = allowAdmin && role === 'ADMIN'
      ? 'ADMIN'
      : role === 'TRAINER'
        ? 'TRAINER'
        : 'CLIENT';

    // Jika TRAINER_ACCESS_CODE diset di server, registrasi TRAINER wajib menyertakan kode akses yang valid.
    const requiredTrainerCode = (process.env.TRAINER_ACCESS_CODE || '').trim();
    if (assignedRole === 'TRAINER' && requiredTrainerCode) {
      if (String(trainerCode || '').trim() !== requiredTrainerCode) {
        throw new ApiError(403, 'Kode akses trainer tidak valid');
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    let user = await userRepository.create({
      email: normalizedEmail,
      fullName: cleanFullName,
      role: assignedRole,
      passwordHash,
    });

    if (assignedRole === 'TRAINER') {
      const personalCode = `PT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      user = await userRepository.setTrainerCode(user.id, personalCode);
    }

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
