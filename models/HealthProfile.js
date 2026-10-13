class HealthProfile {
  constructor(id, userId, currentWeight, height, goal, injuries, allergies, createdAt, updatedAt) {
    this.id = id;
    this.userId = userId;
    this.currentWeight = currentWeight;
    this.height = height;
    this.goal = goal;
    this.injuries = injuries || [];
    this.allergies = allergies || [];
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
  }

  toJSON() {
    return {
      id: this.id,
      userId: this.userId,
      currentWeight: this.currentWeight,
      height: this.height,
      goal: this.goal,
      injuries: this.injuries,
      allergies: this.allergies,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

module.exports = HealthProfile;