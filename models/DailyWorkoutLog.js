class DailyWorkoutLog {
  constructor(id, dailyLogId, workoutItemId, isCompleted, completedAt) {
    this.id = id;
    this.dailyLogId = dailyLogId;
    this.workoutItemId = workoutItemId;
    this.isCompleted = isCompleted;
    this.completedAt = completedAt;
  }

  toJSON() {
    return {
      id: this.id,
      dailyLogId: this.dailyLogId,
      workoutItemId: this.workoutItemId,
      isCompleted: this.isCompleted,
      completedAt: this.completedAt,
    };
  }
}

module.exports = DailyWorkoutLog;