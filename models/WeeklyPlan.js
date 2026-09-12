class WeeklyPlan {
  constructor(id, clientId, trainerId, weekNumber, startDate, endDate, status, aiRawResponse, evalMessage, isReadByClient, createdAt, updatedAt) {
    this.id = id;
    this.clientId = clientId;
    this.trainerId = trainerId;
    this.weekNumber = weekNumber;
    this.startDate = startDate;
    this.endDate = endDate;
    this.status = status;
    this.aiRawResponse = aiRawResponse;
    this.evalMessage = evalMessage;
    this.isReadByClient = isReadByClient;
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  toJSON() {
    return {
      id: this.id,
      clientId: this.clientId,
      trainerId: this.trainerId,
      weekNumber: this.weekNumber,
      startDate: this.startDate,
      endDate: this.endDate,
      status: this.status,
      aiRawResponse: this.aiRawResponse,
      evalMessage: this.evalMessage,
      isReadByClient: this.isReadByClient,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

module.exports = WeeklyPlan;