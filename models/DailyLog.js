class DailyLog {
  constructor(id, clientId, logDate, loggedWeight, stepCount, notes, createdAt, updatedAt) {
    this.id = id;
    this.clientId = clientId;
    this.logDate = logDate;
    this.loggedWeight = loggedWeight;
    this.stepCount = stepCount;
    this.notes = notes;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  toJSON() {
    return {
      id: this.id,
      clientId: this.clientId,
      logDate: this.logDate,
      loggedWeight: this.loggedWeight,
      stepCount: this.stepCount,
      notes: this.notes,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

module.exports = DailyLog;