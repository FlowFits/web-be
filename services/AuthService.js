const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const userRepository = require('../repositories/UserRepository');
const healthProfileRepository = require('../repositories/HealthProfileRepository');
const { ApiError } = require('../middleware/errorHandler');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error('JWT_SECRET wajib diisi di file .env (lihat .env.example)');
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '1d';

class AuthService {
  // Role tidak pernah diterima dari input. Registrasi selalu membuat CLIENT.
  async register({ email, password, fullName }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new ApiError(400, 'Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await userRepository.create({ email, fullName, role: 'CLIENT', passwordHash });

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return { token, user: await this.authUser(user) };
  }

  async login({ email, password }) {
    const user = await userRepository.findByEmail(email);
    if (!user) {
      throw new ApiError(401, 'Email atau password salah');
    }

    const passwordMatch = await bcrypt.compare(password, user.password_hash || '');
    if (!passwordMatch) {
      throw new ApiError(401, 'Email atau password salah');
    }

    const token = jwt.sign(
      { id: user.id, email: user.email, role: user.role },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    return { token, user: await this.authUser(user) };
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

  /**
   * Payload user untuk kebutuhan auth (login/register/me).
   * Mobile memakai `has_personalization` untuk memutuskan apakah onboarding
   * health profile masih perlu ditampilkan.
   */
  async authUser(user) {
    const safe = this.sanitizeUser(user);
    if (user.role !== 'CLIENT') {
      return { ...safe, has_personalization: false };
    }
    const profile = await healthProfileRepository.findByUserId(user.id);
    return { ...safe, has_personalization: Boolean(profile) };
  }
}

module.exports = new AuthService();
