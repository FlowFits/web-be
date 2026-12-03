const crypto = require('crypto');
const trainerInviteRepository = require('../repositories/TrainerInviteRepository');
const trainerClientRepository = require('../repositories/TrainerClientRepository');
const userRepository = require('../repositories/UserRepository');
const trainerClientService = require('./TrainerClientService');
const mailService = require('./MailService');
const { ApiError } = require('../middleware/errorHandler');

class TrainerInviteService {
  async ensureTrainerCode(trainerId) {
    const trainer = await userRepository.findById(trainerId);
    if (!trainer || trainer.role !== 'TRAINER') return null;
    if (trainer.trainer_code) return trainer.trainer_code;

    const code = `PT-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const updated = await userRepository.setTrainerCode(trainer.id, code);
    return updated?.trainer_code || code;
  }

  // Alur 1: Coach mengundang klien lewat email.
  // Wajib PENDING sampai klien menyetujui (tidak ada auto-link).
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

    const existingClient = await userRepository.findByEmail(normalizedEmail);
    if (existingClient && existingClient.role === 'CLIENT') {
      const alreadyLinked = await trainerClientRepository.exists(trainerId, existingClient.id);
      if (alreadyLinked) {
        throw new ApiError(400, 'Klien tersebut sudah terhubung dengan Anda');
      }
    }

    const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const inviteCode = `FLOW-${rawCode}`;
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const invite = await trainerInviteRepository.create({
      trainerId,
      clientId: existingClient?.role === 'CLIENT' ? existingClient.id : null,
      clientEmail: normalizedEmail,
      inviteCode,
      initiatedBy: 'TRAINER',
      expiresAt,
    });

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

    return {
      invite,
      autoLinked: false,
      emailSent,
    };
  }

  async getTrainerInvites(trainerId) {
    const [invites, trainerCode] = await Promise.all([
      trainerInviteRepository.findByTrainerId(trainerId),
      this.ensureTrainerCode(trainerId),
    ]);
    return { invites, trainerCode };
  }

  // Klien melihat daftar undangan PENDING dari coach di aplikasi mobile
  async getPendingForClient(clientId) {
    const client = await userRepository.findById(clientId);
    if (!client || client.role !== 'CLIENT') {
      throw new ApiError(403, 'Endpoint ini hanya untuk akun klien');
    }
    return trainerInviteRepository.findPendingForClientEmail(client.email);
  }

  // Klien menerima undangan coach lewat kode FLOW-XXXX (atau dari notifikasi mobile)
  async acceptInvite(inviteCode, clientId) {
    if (!inviteCode) throw new ApiError(400, 'inviteCode wajib diisi');

    const client = await userRepository.findById(clientId);
    if (!client || client.role !== 'CLIENT') {
      throw new ApiError(403, 'Hanya akun klien yang dapat menerima undangan trainer');
    }

    const invite = await trainerInviteRepository.findByCode(inviteCode.trim());
    if (!invite || invite.initiated_by !== 'TRAINER') {
      throw new ApiError(404, 'Kode undangan tidak ditemukan');
    }

    if (invite.client_email.toLowerCase() !== client.email.toLowerCase()) {
      throw new ApiError(403, 'Kode undangan ini ditujukan untuk email akun lain');
    }

    if (invite.status !== 'PENDING') {
      throw new ApiError(400, `Undangan sudah ${invite.status.toLowerCase()}`);
    }

    if (new Date(invite.expires_at) < new Date()) {
      await trainerInviteRepository.updateStatus(invite.id, 'EXPIRED');
      throw new ApiError(400, 'Kode undangan telah kedaluwarsa');
    }

    const relation = await trainerClientService.addClient(invite.trainer_id, clientId);
    await trainerInviteRepository.updateStatus(invite.id, 'ACCEPTED');

    return {
      message: 'Undangan berhasil diterima. Anda telah terhubung dengan trainer.',
      relation,
    };
  }

  // Klien menolak undangan PENDING dari coach
  async rejectInviteByClient(inviteId, clientId) {
    const client = await userRepository.findById(clientId);
    if (!client || client.role !== 'CLIENT') {
      throw new ApiError(403, 'Hanya akun klien yang dapat menolak undangan');
    }

    const invite = await trainerInviteRepository.findById(inviteId);
    if (!invite || invite.initiated_by !== 'TRAINER') {
      throw new ApiError(404, 'Undangan tidak ditemukan');
    }

    if (invite.client_email.toLowerCase() !== client.email.toLowerCase()) {
      throw new ApiError(403, 'Anda tidak berhak menolak undangan ini');
    }

    if (invite.status !== 'PENDING') {
      throw new ApiError(400, `Undangan sudah ${invite.status.toLowerCase()}`);
    }

    await trainerInviteRepository.updateStatus(invite.id, 'REJECTED');
    return { message: 'Undangan telah ditolak.' };
  }

  // Alur 2: Klien memasukkan Kode Coach (PT-XXXXXX) sendiri di mobile.
  // Status PENDING menunggu persetujuan coach di web dashboard.
  async requestTrainerByCode(trainerCode, clientId) {
    if (!trainerCode || typeof trainerCode !== 'string') {
      throw new ApiError(400, 'trainerCode wajib diisi');
    }

    const client = await userRepository.findById(clientId);
    if (!client || client.role !== 'CLIENT') {
      throw new ApiError(403, 'Hanya akun klien yang dapat mengajukan koneksi trainer');
    }

    const trainer = await userRepository.findByTrainerCode(trainerCode);
    if (!trainer) {
      throw new ApiError(404, 'Kode coach tidak ditemukan');
    }

    const alreadyLinked = await trainerClientRepository.exists(trainer.id, client.id);
    if (alreadyLinked) {
      throw new ApiError(400, 'Anda sudah terhubung dengan coach ini');
    }

    const existingReq = await trainerInviteRepository.findPendingClientRequest(trainer.id, client.id);
    if (existingReq) {
      return {
        message: 'Permintaan Anda sudah terkirim dan menunggu persetujuan coach.',
        request: existingReq,
        trainer: { id: trainer.id, fullName: trainer.full_name, trainerCode: trainer.trainer_code },
      };
    }

    const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const requestCode = `REQ-${rawCode}`;
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const request = await trainerInviteRepository.create({
      trainerId: trainer.id,
      clientId: client.id,
      clientEmail: client.email,
      inviteCode: requestCode,
      initiatedBy: 'CLIENT',
      expiresAt,
    });

    return {
      message: `Permintaan bergabung ke ${trainer.full_name} berhasil dikirim. Menunggu persetujuan coach.`,
      request,
      trainer: { id: trainer.id, fullName: trainer.full_name, trainerCode: trainer.trainer_code },
    };
  }

  // Coach menyetujui permintaan bergabung dari klien (initiated_by === 'CLIENT')
  async approveClientRequest(inviteId, trainerId) {
    const invite = await trainerInviteRepository.findById(inviteId);
    if (!invite || invite.initiated_by !== 'CLIENT') {
      throw new ApiError(404, 'Permintaan klien tidak ditemukan');
    }

    if (invite.trainer_id !== trainerId) {
      throw new ApiError(403, 'Anda tidak berhak menyetujui permintaan ini');
    }

    if (invite.status !== 'PENDING') {
      throw new ApiError(400, `Permintaan sudah ${invite.status.toLowerCase()}`);
    }

    if (new Date(invite.expires_at) < new Date()) {
      await trainerInviteRepository.updateStatus(invite.id, 'EXPIRED');
      throw new ApiError(400, 'Permintaan telah kedaluwarsa');
    }

    let clientId = invite.client_id;
    if (!clientId) {
      const client = await userRepository.findByEmail(invite.client_email);
      clientId = client?.id;
    }
    if (!clientId) {
      throw new ApiError(404, 'Akun klien tidak ditemukan');
    }

    const relation = await trainerClientService.addClient(trainerId, clientId);
    await trainerInviteRepository.updateStatus(invite.id, 'ACCEPTED');

    return {
      message: 'Permintaan klien berhasil disetujui.',
      relation,
    };
  }

  // Coach menolak permintaan bergabung dari klien
  async rejectClientRequest(inviteId, trainerId) {
    const invite = await trainerInviteRepository.findById(inviteId);
    if (!invite || invite.initiated_by !== 'CLIENT') {
      throw new ApiError(404, 'Permintaan klien tidak ditemukan');
    }

    if (invite.trainer_id !== trainerId) {
      throw new ApiError(403, 'Anda tidak berhak menolak permintaan ini');
    }

    if (invite.status !== 'PENDING') {
      throw new ApiError(400, `Permintaan sudah ${invite.status.toLowerCase()}`);
    }

    await trainerInviteRepository.updateStatus(invite.id, 'REJECTED');
    return { message: 'Permintaan klien telah ditolak.' };
  }
}

module.exports = new TrainerInviteService();
