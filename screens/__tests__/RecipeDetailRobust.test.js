import React from "react";
import { render, waitFor, fireEvent, act } from "@testing-library/react-native";
import RecipeDetailScreen from "../RecipeDetailScreen";

let mockRecipe;
jest.mock("../../components/ScreenStatusBar", () => () => null);
jest.mock("../../util/database", () => ({
  fetchRecipeById: jest.fn(() => mockRecipe()),
  deleteRecipeById: jest.fn(),
  saveRecipeNutrition: jest.fn(),
}));
jest.mock("../../util/substitute", () => ({ fetchSubstitutes: jest.fn() }));
jest.mock("../../util/shareRecipes", () => ({ shareRecipes: jest.fn() }));
jest.mock("../../util/shopping", () => ({ addToShoppingList: jest.fn() }));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  return {
    usePrefs: () => normalizePrefs({ diet: { style: "vegan" }, nutritionMode: "inline" }),
    savePrefs: jest.fn(),
  };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const { fetchSubstitutes } = require("../../util/substitute");
const goBack = jest.fn();
const renderIt = () =>
  render(<RecipeDetailScreen navigation={{ navigate: jest.fn(), goBack }} route={{ params: { recipeId: 7 } }} />);

const recipe = (extra = {}) => ({
  id: 7,
  title: "מתכון",
  servings: 4,
  totalTime: "20 דקות",
  categoryNames: "עיקריות",
  ingredients: JSON.stringify([
    { name: "חלב", quantity: 1, unit: "כוס" },
    { name: "ביצים", quantity: 2, unit: "יחידה" },
  ]),
  instructions: JSON.stringify({ 1: "מערבבים." }),
  tags: "[]",
  est_idx: "[]",
  ...extra,
});

beforeEach(() => {
  goBack.mockClear();
  fetchSubstitutes.mockReset();
});

it("shows a message and a back button when the recipe cannot be loaded", async () => {
  mockRecipe = () => Promise.reject(new Error("db"));
  const screen = renderIt();
  await waitFor(() => screen.getByText("לא הצלחנו לטעון את המתכון"));
  fireEvent.press(screen.getByText("חזרה"));
  expect(goBack).toHaveBeenCalled();
});

it("shows the same when the recipe does not exist", async () => {
  mockRecipe = async () => null;
  const screen = renderIt();
  await waitFor(() => screen.getByText("לא הצלחנו לטעון את המתכון"));
});

it("a slow answer for an earlier ingredient does not replace the sheet of a later one", async () => {
  mockRecipe = async () => recipe();
  let resolveFirst;
  fetchSubstitutes
    .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
    .mockImplementationOnce(async () => [{ name: "שקדים", quantity: 1, unit: "כוס", note: "" }]);
  const screen = renderIt();
  await waitFor(() => screen.getAllByText("החלפה"));
  const [first, second] = screen.getAllByText("החלפה");
  fireEvent.press(first);
  fireEvent.press(second);
  await waitFor(() => screen.getByText(/שקדים/));
  await act(async () => {
    resolveFirst([{ name: "סויה", quantity: 1, unit: "כוס", note: "" }]);
  });
  expect(screen.queryByText(/סויה/)).toBeNull();
  expect(screen.getByText(/שקדים/)).toBeTruthy();
});

it("marks the nutrition numbers as stale once a substitute is applied", async () => {
  const key = require("../../util/nutrition").nutritionKey(JSON.parse(recipe().ingredients), 4);
  mockRecipe = async () =>
    recipe({
      nutrition: JSON.stringify({
        key,
        servings: 4,
        total: {},
        per_serving: { calories: 600, protein_g: 22, carbs_g: 101, fat_g: 12 },
      }),
    });
  fetchSubstitutes.mockResolvedValue([{ name: "שקדים", quantity: 1, unit: "כוס", note: "" }]);
  const screen = renderIt();
  await waitFor(() => screen.getByTestId("nutrition-line"));
  expect(screen.queryByText("לפני ההחלפות")).toBeNull();
  fireEvent.press(screen.getAllByText("החלפה")[0]);
  await waitFor(() => screen.getByText(/שקדים/));
  fireEvent.press(screen.getAllByText("החלפה").pop()); // the option in the sheet
  await waitFor(() => screen.getByText("לפני ההחלפות"));
});
