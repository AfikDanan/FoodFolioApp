// The recipe categories that suit each meal slot. Its own module so planner.js and mealSuggestions.js
// can both use it without importing each other.
export const MEAL_CATS = {
  בוקר: ["ארוחות בוקר"],
  "ביניים 1": ["מאפים", "ארוחות בוקר"],
  צהריים: ["סלטים", "עיקריות", "תוספות"],
  "ביניים 2": ["מאפים", "קינוחים"],
  ערב: ["עיקריות"],
};
