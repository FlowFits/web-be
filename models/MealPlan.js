class MealPlan {
  constructor(id, weeklyPlanId, day, targetCalories, targetProtein, targetCarbs, targetFats) {
    this.id = id;
    this.weeklyPlanId = weeklyPlanId;
    this.day = day;
    this.targetCalories = targetCalories;
    this.targetProtein = targetProtein;
    this.targetCarbs = targetCarbs;
    this.targetFats = targetFats;
  }

  toJSON() {
    return {
      id: this.id,
      weeklyPlanId: this.weeklyPlanId,
      day: this.day,
      targetCalories: this.targetCalories,
      targetProtein: this.targetProtein,
      targetCarbs: this.targetCarbs,
      targetFats: this.targetFats,
    };
  }
}

module.exports = MealPlan;