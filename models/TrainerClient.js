class TrainerClient {
  constructor(id, trainerId, clientId, isActive, createdAt) {
    this.id = id;
    this.trainerId = trainerId;
    this.clientId = clientId;
    this.isActive = isActive;
    this.createdAt = createdAt;
  }

  toJSON() {
    return {
      id: this.id,
      trainerId: this.trainerId,
      clientId: this.clientId,
      isActive: this.isActive,
      createdAt: this.createdAt,
    };
  }
}

module.exports = TrainerClient;