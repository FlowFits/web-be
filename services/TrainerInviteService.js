
const crypto = require('crypto');
const trainerInviteRepository = require('../repositories/TrainerInviteRepository');
const userRepository = require('../repositories/UserRepository');
const trainerClientService = require('./TrainerClientService');
const mailService = require('./MailService');
const { ApiError } = require('../middleware/errorHandler');

class TrainerInviteService {
  async createInvite(trainerId, clientEmail) {
    if (!clientEmail || typeof clientEmail !== 'string') {
      throw new ApiError(400, 'clientEmail wajib diisi');
    }

    const normalizedEmail = clientEmail.trim().toLowerCase();

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      throw new ApiError(400, 'Format email tidak valid');
    }

    const trainer = await userRepository.findById(trainerId);
    if (!trainer || trainer.role !== 'TRAINER') {
      throw new ApiError(403, 'Hanya trainer yang dapat membuat undangan');
    }

    // Generate random 8-character invite code
    const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const inviteCode = `FLOW-${rawCode}`;
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invite = await trainerInviteRepository.create({
      trainerId,
      clientEmail: normalizedEmail,
      inviteCode,
      expiresAt,
    });

    // Semua undangan tetap PENDING sampai klien menerima invite code.
    // Tidak ada auto-link meskipun email sudah terdaftar.

    let emailSent = false;

    if ((process.env.OTP_MODE || 'console').trim().toLowerCase() === 'email') {
      try {
        await mailService.sendTrainerInviteEmail(normalizedEmail, {
          trainerName: trainer.full_name || 'Trainer FlowFits',
          inviteCode,
          expiresAt,
        });

        emailSent = true;
      } catch (err) {
        console.error(
          `[TrainerInvite] Gagal mengirim email undangan ke ${normalizedEmail}: ${err.message}`
        );
      }
    }

    // Struktur respons dipertahankan agar UI lama tetap kompatibel.
    return {
      invite,
      autoLinked: false,
      emailSent,
    };
  }

  async getTrainerInvites(trainerId) {
    return trainerInviteRepository.findByTrainerId(trainerId);
  }

  async deleteInvite(trainerId, inviteId) {
    const invite = await trainerInviteRepository.findById(inviteId);

    if (!invite) {
      throw new ApiError(404, 'Undangan tidak ditemukan');
    }

    if (String(invite.trainer_id) !== String(trainerId)) {
      throw new ApiError(
        403,
        'Anda tidak memiliki akses untuk menghapus undangan ini'
      );
    }

    await trainerInviteRepository.delete(inviteId);

    return { deleted: true };
  }

  async acceptInvite(inviteCode, clientId) {
    if (!inviteCode || typeof inviteCode !== 'string' || !inviteCode.trim()) {
      throw new ApiError(400, 'inviteCode wajib diisi');
    }

    const invite = await trainerInviteRepository.findByCode(
      inviteCode.trim().toUpperCase()
    );

    if (!invite) {
      throw new ApiError(404, 'Kode undangan tidak ditemukan');
    }

    if (invite.status !== 'PENDING') {
      throw new ApiError(
        400,
        `Undangan sudah ${invite.status.toLowerCase()}`
      );
    }

    if (new Date(invite.expires_at).getTime() <= Date.now()) {
      await trainerInviteRepository.updateStatus(invite.id, 'EXPIRED');
      throw new ApiError(400, 'Kode undangan telah kedaluwarsa');
    }

    const client = await userRepository.findById(clientId);

    if (!client) {
      throw new ApiError(404, 'User klien tidak ditemukan');
    }

    if (client.role !== 'CLIENT') {
      throw new ApiError(
        403,
        'Hanya akun klien yang dapat menerima undangan trainer'
      );
    }

    // Email akun harus tersedia dan cocok dengan email undangan.
    const invitedEmail = String(invite.client_email || '')
      .trim()
      .toLowerCase();

    const accountEmail = String(client.email || '')
      .trim()
      .toLowerCase();

    if (!invitedEmail || !accountEmail || invitedEmail !== accountEmail) {
      throw new ApiError(
        403,
        'Undangan ini ditujukan untuk alamat email lain'
      );
    }

    // Relasi dibuat hanya setelah klien berhasil menerima undangan.
    const relation = await trainerClientService.addClient(
      invite.trainer_id,
      clientId
    );

    await trainerInviteRepository.updateStatus(invite.id, 'ACCEPTED');

    return {
      message: 'Undangan berhasil diterima. Anda telah terhubung dengan trainer.',
      relation,
    };
  }
}

module.exports = new TrainerInviteService();
