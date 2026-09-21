const userRepository = require('../repositories/UserRepository');
const { ApiError } = require('../middleware/errorHandler');

class UserService {
  async getById(id) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    return this.sanitize(user);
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

  async update(id, data) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    const updated = await userRepository.update(id, data);
    return this.sanitize(updated);
  }

  async delete(id) {
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    await userRepository.delete(id);
  }

  sanitize(user) {
    const { password_hash, fcm_token, ...safe } = user;
    return safe;
  }
}

module.exports = new UserService();
