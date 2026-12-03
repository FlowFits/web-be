const crypto = require('crypto');
const trainerInviteRepository = require('../repositories/TrainerInviteRepository');
const userRepository = require('../repositories/UserRepository');
const trainerClientService = require('./TrainerClientService');
const mailService = require('./MailService');
const { ApiError } = require('../middleware/errorHandler');

class TrainerInviteService {
  async createInvite(trainerId, clientEmail) {
    if (!clientEmail) throw new ApiError(400, 'clientEmail wajib diisi');
    const normalizedEmail = clientEmail.trim().toLowerCase();

    const trainer = await userRepository.findById(trainerId);
    if (!trainer || trainer.role !== 'TRAINER') {
      throw new ApiError(403, 'Hanya trainer yang dapat membuat undangan');
    }

    // Generate random 8-character invite code
    const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const inviteCode = `FLOW-${rawCode}`;
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    const invite = await trainerInviteRepository.create({
      trainerId,
      clientEmail: normalizedEmail,
      inviteCode,
      expiresAt,
    });

    // Cek apakah klien dengan email tersebut sudah terdaftar di sistem
    const existingClient = await userRepository.findByEmail(normalizedEmail);
    if (existingClient && existingClient.role === 'CLIENT') {
      // Otomatis tautkan relasi trainer-client
      const relation = await trainerClientService.addClient(trainerId, existingClient.id);
      await trainerInviteRepository.updateStatus(invite.id, 'ACCEPTED');
      return {
        invite: { ...invite, status: 'ACCEPTED' },
        autoLinked: true,
        client: { id: existingClient.id, email: existingClient.email, fullName: existingClient.full_name },
        relation,
      };
    }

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
        console.error(`[TrainerInvite] Gagal mengirim email undangan ke ${normalizedEmail}: ${err.message}`);
      }
    }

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
    if (invite.trainer_id !== trainerId) {
      throw new ApiError(403, 'Anda tidak memiliki akses untuk menghapus undangan ini');
    }
    await trainerInviteRepository.delete(inviteId);
    return { deleted: true };
  }

  async acceptInvite(inviteCode, clientId) {
    if (!inviteCode) throw new ApiError(400, 'inviteCode wajib diisi');
    const invite = await trainerInviteRepository.findByCode(inviteCode.trim());
    if (!invite) throw new ApiError(404, 'Kode undangan tidak ditemukan');

    if (invite.status !== 'PENDING') {
      throw new ApiError(400, `Undangan sudah ${invite.status.toLowerCase()}`);
    }

    if (new Date(invite.expires_at) < new Date()) {
      await trainerInviteRepository.updateStatus(invite.id, 'EXPIRED');
      throw new ApiError(400, 'Kode undangan telah kedaluwarsa');
    }

    const client = await userRepository.findById(clientId);
    if (!client) throw new ApiError(404, 'User klien tidak ditemukan');
    if (client.role !== 'CLIENT') {
      throw new ApiError(403, 'Hanya akun klien yang dapat menerima undangan trainer');
    }
    if (
      invite.client_email
      && client.email
      && client.email.trim().toLowerCase() !== invite.client_email.trim().toLowerCase()
    ) {
      throw new ApiError(403, 'Undangan ini ditujukan untuk alamat email lain');
    }

    const relation = await trainerClientService.addClient(invite.trainer_id, clientId);
    await trainerInviteRepository.updateStatus(invite.id, 'ACCEPTED');

    return {
      message: 'Undangan berhasil diterima. Anda telah terhubung dengan trainer.',
      relation,
    };
  }
}

module.exports = new TrainerInviteService();

