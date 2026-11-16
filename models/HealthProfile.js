class HealthProfile {
  constructor(
    id,
    userId,
    currentWeight,
    height,
    goal,
    injuries,
    allergies,
    createdAt,
    updatedAt,
    {
      age = null,
      gender = null,
      activityLevel = null,
      experienceLevel = null,
      targetWeightKg = null,
      targetDate = null,
    } = {}
  ) {
    this.id = id;
    this.userId = userId;
    this.currentWeight = currentWeight;
    this.height = height;
    this.goal = goal;
    this.injuries = injuries || [];
    this.allergies = allergies || [];
    this.createdAt = createdAt;
    this.updatedAt = updatedAt;
    this.age = age;
    this.gender = gender;
    this.activityLevel = activityLevel;
    this.experienceLevel = experienceLevel;
    this.targetWeightKg = targetWeightKg;
    this.targetDate = targetDate;
  }

  toJSON() {
    return {
      id: this.id,
      userId: this.userId,
      currentWeight: this.currentWeight,
      targetWeightKg: this.targetWeightKg,
      targetDate: this.targetDate,
      height: this.height,
      age: this.age,
      gender: this.gender,
      goal: this.goal,
      activityLevel: this.activityLevel,
      experienceLevel: this.experienceLevel,
      injuries: this.injuries,
      allergies: this.allergies,
      createdAt: this.createdAt,
      updatedAt: this.updatedAt,
    };
  }
}

module.exports = HealthProfile;
