class MealItem {
  constructor(id, mealPlanId, mealCategory, foodName, portionDescription, calories) {
    this.id = id;
    this.mealPlanId = mealPlanId;
    this.mealCategory = mealCategory;
    this.foodName = foodName;
    this.portionDescription = portionDescription;
    this.calories = calories;
  }

  toJSON() {
    return {
      id: this.id,
      mealPlanId: this.mealPlanId,
      mealCategory: this.mealCategory,
      foodName: this.foodName,
      portionDescription: this.portionDescription,
      calories: this.calories,
    };
  }
}

module.exports = MealItem;