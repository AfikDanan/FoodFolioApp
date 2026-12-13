import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import RecipeDetailScreen from "../RecipeDetailScreen";

jest.mock("../../components/ScreenStatusBar", () => () => null);
jest.mock("../../util/database", () => ({
  fetchRecipeById: jest.fn(async () => ({
    id: 7,
    title: "פסטה",
    servings: 4,
    totalTime: "20 דקות",
    categoryNames: "עיקריות",
    ingredients: JSON.stringify([{ name: "ספגטי", quantity: 500, unit: "גרם" }]),
    instructions: JSON.stringify({ 1: "מבשלים." }),
    tags: "[]",
    est_idx: "[]",
    nutrition: JSON.stringify({
      key: require("../../util/nutrition").nutritionKey([{ name: "ספגטי", quantity: 500, unit: "גרם" }], 4),
      servings: 4,
      total: { calories: 2400, protein_g: 88, carbs_g: 404, fat_g: 48, fiber_g: 24, sugar_g: 32, sat_fat_g: 16, sodium_mg: 1680 },
      per_serving: { calories: 600, protein_g: 22, carbs_g: 101, fat_g: 12, fiber_g: 6, sugar_g: 8, sat_fat_g: 4, sodium_mg: 420 },
    }),
  })),
  deleteRecipeById: jest.fn(),
  saveRecipeNutrition: jest.fn(),
}));
jest.mock("../../util/substitute", () => ({ fetchSubstitutes: jest.fn() }));
jest.mock("../../util/shareRecipes", () => ({ shareRecipes: jest.fn() }));
jest.mock("../../util/shopping", () => ({ addToShoppingList: jest.fn() }));
let mockMode = "inline";
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  return {
    usePrefs: () => normalizePrefs({ nutritionMode: mockMode }),
    savePrefs: jest.fn(async () => {}),
  };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const { savePrefs } = require("../../util/prefs");
const renderIt = () =>
  render(<RecipeDetailScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} route={{ params: { recipeId: 7 } }} />);

beforeEach(() => {
  mockMode = "inline";
  savePrefs.mockClear();
});

it("shows the cached line in the header and opens the card on tap", async () => {
  const screen = renderIt();
  await waitFor(() => expect(screen.getByLabelText(/600 קלוריות/)).toBeTruthy());
  expect(screen.queryByTestId("nutrition-button")).toBeNull();
  expect(screen.queryByTestId("nutrition-card")).toBeNull();
  fireEvent.press(screen.getByTestId("nutrition-line"));
  await waitFor(() => expect(screen.getByTestId("nutrition-card")).toBeTruthy());
  expect(screen.getByText("ערכים תזונתיים · הערכה")).toBeTruthy();
});

it("whole-recipe toggle multiplies by the servings on the page", async () => {
  const screen = renderIt();
  await waitFor(() => screen.getByTestId("nutrition-line"));
  fireEvent.press(screen.getByLabelText("יותר מנות")); // 5 servings
  fireEvent.press(screen.getByTestId("nutrition-line"));
  await waitFor(() => screen.getByTestId("nutrition-grid"));
  expect(screen.getAllByText("600").length).toBeGreaterThan(0);
  fireEvent.press(screen.getByText("לכל המתכון"));
  expect(screen.getByText("3000")).toBeTruthy();
});

it("hidden mode shows the button, not the line, and the card switch saves the mode", async () => {
  mockMode = "button";
  const screen = renderIt();
  await waitFor(() => screen.getByTestId("nutrition-button"));
  expect(screen.queryByTestId("nutrition-line")).toBeNull();
  fireEvent.press(screen.getByTestId("nutrition-button"));
  await waitFor(() => screen.getByTestId("nutrition-card"));
  fireEvent.press(screen.getByLabelText("להציג תמיד בדף המתכון"));
  expect(savePrefs).toHaveBeenCalledWith({ nutritionMode: "inline" });
});
