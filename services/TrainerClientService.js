const trainerClientRepository = require('../repositories/TrainerClientRepository');
const dailyLogService = require('./DailyLogService');
const { ApiError } = require('../middleware/errorHandler');

class TrainerClientService {
  // `id` sengaja diarahkan ke id user klien supaya konsisten dengan clientId
  // yang dipakai endpoint lain; id relasi disimpan di `relation_id`.
  normalizeRelation(relation) {
    if (!relation) return relation;
    return {
      ...relation,
      id: relation.client_id,
      relation_id: relation.id,
    };
  }

  async getTrainerClients(trainerId) {
    const clients = await trainerClientRepository.findByTrainerId(trainerId);
    const clientsWithStats = await Promise.all(
      clients.map(async (c) => {
        const recentLogs = await dailyLogService.getRecentByClientId(c.client_id, 7);
        const completionRate = this.calcCompletionRate(recentLogs);
        return {
          ...this.normalizeRelation(c),
          client_name: c.client_name,
          client_email: c.client_email,
          client_avatar: c.client_avatar,
          stats: {
            daysTracked: recentLogs.length,
            completionRate,
            status: completionRate >= 80 ? 'green' : completionRate >= 50 ? 'yellow' : 'red',
          },
        };
      })
    );
    return clientsWithStats;
  }

  async getClientTrainer(clientId) {
    const relation = await trainerClientRepository.findByClientId(clientId);
    return relation[0] || null;
  }

  async addClient(trainerId, clientId) {
    const existing = await trainerClientRepository.findRelationship(trainerId, clientId);
    if (existing) {
      if (existing.is_active) throw new ApiError(400, 'Relasi sudah aktif');
      await trainerClientRepository.activate(existing.id);
      return this.normalizeRelation(await trainerClientRepository.findById(existing.id));
    }
    const created = await trainerClientRepository.create({ trainerId, clientId });
    return this.normalizeRelation(created);
  }

  async removeClient(trainerId, clientId) {
    const existing = await trainerClientRepository.findRelationship(trainerId, clientId);
    if (!existing) throw new ApiError(404, 'Relasi tidak ditemukan');
    await trainerClientRepository.deactivate(existing.id);
  }

  async getClientCount(trainerId) {
    return trainerClientRepository.getTrainerClientCount(trainerId);
  }

  async isTrainerOfClient(trainerId, clientId) {
    const relation = await trainerClientRepository.findRelationship(trainerId, clientId);
    return relation && relation.is_active;
  }

  calcCompletionRate(logs) {
    if (logs.length === 0) return 0;
    const total = logs.reduce((sum, l) => sum + (l.workoutProgress?.total || 0) + (l.mealProgress?.total || 0), 0);
    const completed = logs.reduce((sum, l) => sum + (l.workoutProgress?.completed || 0) + (l.mealProgress?.completed || 0), 0);
    return total > 0 ? Math.round((completed / total) * 100) : 0;
  }
}

module.exports = new TrainerClientService();
