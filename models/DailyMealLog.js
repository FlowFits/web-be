class DailyMealLog {
  constructor(id, dailyLogId, mealItemId, isCompleted, completedAt) {
    this.id = id;
    this.dailyLogId = dailyLogId;
    this.mealItemId = mealItemId;
    this.isCompleted = isCompleted;
    this.completedAt = completedAt;
  }

  toJSON() {
    return {
      id: this.id,
      dailyLogId: this.dailyLogId,
      mealItemId: this.mealItemId,
      isCompleted: this.isCompleted,
      completedAt: this.completedAt,
    };
  }
}

module.exports = DailyMealLog;