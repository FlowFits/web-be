class WorkoutPlan {
  constructor(id, weeklyPlanId, day, title) {
    this.id = id;
    this.weeklyPlanId = weeklyPlanId;
    this.day = day;
    this.title = title;
  }

  toJSON() {
    return {
      id: this.id,
      weeklyPlanId: this.weeklyPlanId,
      day: this.day,
      title: this.title,
    };
  }
}

module.exports = WorkoutPlan;