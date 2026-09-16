class WorkoutItem {
  constructor(id, workoutPlanId, exerciseName, sets, reps, recommendedWeight, notes, orderIndex) {
    this.id = id;
    this.workoutPlanId = workoutPlanId;
    this.exerciseName = exerciseName;
    this.sets = sets;
    this.reps = reps;
    this.recommendedWeight = recommendedWeight;
    this.notes = notes;
    this.orderIndex = orderIndex;
  }

  toJSON() {
    return {
      id: this.id,
      workoutPlanId: this.workoutPlanId,
      exerciseName: this.exerciseName,
      sets: this.sets,
      reps: this.reps,
      recommendedWeight: this.recommendedWeight,
      notes: this.notes,
      orderIndex: this.orderIndex,
    };
  }
}

module.exports = WorkoutItem;