const { v4: uuidv4 } = require('uuid');
const { cloudinary, avatarFolder, isConfigured } = require('../src/config/cloudinary');
const userRepository = require('../repositories/UserRepository');
const userService = require('./UserService');
const { ApiError } = require('../middleware/errorHandler');

const RESIZE = [
  { width: 512, height: 512, crop: 'fill', gravity: 'face' },
  { quality: 'auto' },
];

class AvatarService {
  isConfigured() {
    return isConfigured();
  }

  assertConfigured() {
    if (!isConfigured()) {
      throw new ApiError(503, 'Cloudinary belum dikonfigurasi di server');
    }
  }

  async updateAvatar(userId, file) {
    this.assertConfigured();

    const user = await userRepository.findById(userId);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');
    if (!file || !file.buffer) throw new ApiError(400, 'File avatar wajib diunggah');

    const uploaded = await this.upload(file.buffer, userId);

    // Gagal menghapus avatar lama tidak boleh membatalkan avatar baru.
    if (user.avatar_url) {
      await this.destroyByUrl(user.avatar_url);
    }

    const updated = await userRepository.update(userId, {
      avatarUrl: uploaded.secure_url,
    });

    return userService.sanitize(updated);
  }

  async removeAvatar(userId) {
    const user = await userRepository.findById(userId);
    if (!user) throw new ApiError(404, 'User tidak ditemukan');

    if (user.avatar_url) {
      await this.destroyByUrl(user.avatar_url);
    }

    const updated = await userRepository.update(userId, { avatarUrl: null });
    return userService.sanitize(updated);
  }

  upload(buffer, userId) {
    const publicId = `${userId}-${uuidv4()}`;
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          folder: avatarFolder,
          public_id: publicId,
          resource_type: 'image',
          overwrite: false,
          transformation: RESIZE,
        },
        (error, result) => {
          if (error) {
            return reject(
              new ApiError(502, `Upload avatar ke Cloudinary gagal: ${error.message}`)
            );
          }
          resolve(result);
        }
      );
      stream.end(buffer);
    });
  }

  async destroyByUrl(url) {
    const publicId = this.extractPublicId(url);
    if (!publicId) return;
    try {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
        invalidate: true,
      });
    } catch (error) {
      console.warn(`[AVATAR] Gagal menghapus avatar lama (${publicId}): ${error.message}`);
    }
  }

  extractPublicId(url) {
    if (typeof url !== 'string' || !url.includes('res.cloudinary.com')) return null;
    const marker = '/upload/';
    const idx = url.indexOf(marker);
    if (idx === -1) return null;

    let path = url.slice(idx + marker.length).split('?')[0];
    let segments = path.split('/');

    if (segments[0] && /^v\d+$/.test(segments[0])) segments.shift();
    // Buang segmen transformasi (mis. w_512,h_512,c_fill) kalau ada.
    while (segments.length > 1 && /(^|,)[a-z]+_/.test(segments[0])) segments.shift();

    path = segments.join('/');
    path = path.replace(/\.[A-Za-z0-9]+$/, '');
    return path || null;
  }
}

module.exports = new AvatarService();
