const crypto = require('crypto');
const bcrypt = require('bcrypt');
const userRepository = require('../repositories/UserRepository');
const healthProfileRepository = require('../repositories/HealthProfileRepository');
const { ApiError } = require('../middleware/errorHandler');

const VALID_ROLES = new Set(['ADMIN', 'TRAINER', 'CLIENT']);
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class UserService {
  async getById(id) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    return this.sanitizeAuth(user);
  }

  async getByEmail(email) {
    return userRepository.findByEmail(email);
  }

  async getAll() {
    const users = await userRepository.findAll();
    return users.map(u => this.sanitize(u));
  }

  async getAllByRole(role) {
    const users = await userRepository.findByRole(role);
    return users.map(u => this.sanitize(u));
  }

  async list({ q = '', role = null, limit = null, offset = 0 } = {}) {
    let normalizedRole = null;
    if (role !== null && role !== undefined && String(role).trim() !== '') {
      normalizedRole = String(role).trim().toUpperCase();
      if (!VALID_ROLES.has(normalizedRole)) {
        throw new ApiError(400, 'role harus ADMIN, TRAINER, atau CLIENT');
      }
    }

    let safeLimit = null;
    if (limit !== null && limit !== undefined && String(limit).trim() !== '') {
      const parsedLimit = Number(limit);
      if (!Number.isInteger(parsedLimit) || parsedLimit < 1) {
        throw new ApiError(400, 'limit harus bilangan bulat positif');
      }
      safeLimit = Math.min(parsedLimit, 500);
    }

    let safeOffset = 0;
    if (offset !== null && offset !== undefined && String(offset).trim() !== '') {
      const parsedOffset = Number(offset);
      if (!Number.isInteger(parsedOffset) || parsedOffset < 0) {
        throw new ApiError(400, 'offset harus bilangan bulat >= 0');
      }
      safeOffset = parsedOffset;
    }

    const { rows, total } = await userRepository.findAllFiltered({
      q,
      role: normalizedRole,
      limit: safeLimit,
      offset: safeOffset,
    });

    return {
      users: rows.map(u => this.sanitize(u)),
      pagination: {
        total,
        limit: safeLimit ?? total,
        offset: safeOffset,
      },
    };
  }

  async update(id, data) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    const updated = await userRepository.update(id, data);
    return this.sanitize(updated);
  }

  // Update penuh versi ADMIN (termasuk email, role, dan reset password).
  async adminUpdate(id, data = {}) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');

    const { fullName, email, role, password, avatarUrl, fcmToken } = data;
    const profileUpdates = {};
    let passwordHash = null;

    if (fullName !== undefined) {
      const cleanName = String(fullName).trim();
      if (cleanName.length < 2) {
        throw new ApiError(400, 'Nama lengkap minimal 2 karakter');
      }
      profileUpdates.fullName = cleanName;
    }

    if (email !== undefined) {
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!EMAIL_PATTERN.test(normalizedEmail)) {
        throw new ApiError(400, 'Format email tidak valid');
      }
      const existing = await userRepository.findByEmail(normalizedEmail);
      if (existing && existing.id !== id) {
        throw new ApiError(409, 'Email sudah digunakan pengguna lain');
      }
      profileUpdates.email = normalizedEmail;
    }

    if (role !== undefined) {
      const nextRole = String(role).trim().toUpperCase();
      if (!VALID_ROLES.has(nextRole)) {
        throw new ApiError(400, 'role harus ADMIN, TRAINER, atau CLIENT');
      }
      if (user.role === 'ADMIN' && nextRole !== 'ADMIN') {
        const adminCount = await userRepository.countByRole('ADMIN');
        if (adminCount <= 1) {
          throw new ApiError(409, 'Admin terakhir tidak dapat diturunkan rolenya');
        }
      }
      profileUpdates.role = nextRole;
    }

    if (password !== undefined && password !== null && String(password) !== '') {
      if (String(password).length < 6) {
        throw new ApiError(400, 'Password minimal 6 karakter');
      }
      passwordHash = await bcrypt.hash(String(password), 10);
    }

    if (avatarUrl !== undefined) profileUpdates.avatarUrl = avatarUrl;
    if (fcmToken !== undefined) profileUpdates.fcmToken = fcmToken;

    if (Object.keys(profileUpdates).length === 0 && !passwordHash) {
      throw new ApiError(400, 'Minimal satu field harus diisi');
    }

    let updated = user;
    if (Object.keys(profileUpdates).length > 0) {
      updated = await userRepository.update(id, profileUpdates);
    }
    if (passwordHash) {
      updated = await userRepository.updatePassword(id, passwordHash);
    }

    // Trainer perlu trainer_code agar fitur undangan/kode coach tetap berfungsi.
    if (updated.role === 'TRAINER' && !updated.trainer_code) {
      const personalCode = `PT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      updated = await userRepository.setTrainerCode(id, personalCode);
    }

    return this.sanitize(updated);
  }

  async delete(id, actorId = null) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    if (actorId && user.id === actorId) {
      throw new ApiError(400, 'Tidak dapat menghapus akun sendiri');
    }
    if (user.role === 'ADMIN') {
      const adminCount = await userRepository.countByRole('ADMIN');
      if (adminCount <= 1) {
        throw new ApiError(409, 'Admin terakhir tidak dapat dihapus');
      }
    }
    await userRepository.delete(id);
  }

  sanitize(user) {
    const { password_hash, fcm_token, ...safe } = user;
    return safe;
  }

  /// Sama seperti sanitize, tapi menambahkan flag onboarding yang dipakai mobile.
  async sanitizeAuth(user) {
    const safe = this.sanitize(user);
    if (user.role !== 'CLIENT') {
      return { ...safe, has_personalization: false };
    }
    const profile = await healthProfileRepository.findByUserId(user.id);
    return { ...safe, has_personalization: Boolean(profile) };
  }
}

module.exports = new UserService();
