import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import EditRecipeScreen from "../EditRecipeScreen";

let mockRecipe;
const mockUpdate = jest.fn(async () => true);
jest.mock("../../util/database", () => ({
  fetchRecipeById: jest.fn(() => mockRecipe()),
  fetchAllCategories: jest.fn(async () => []),
  updateRecipeWithCategories: (...a) => mockUpdate(...a),
}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const nav = { goBack: jest.fn(), reset: jest.fn() };
const renderIt = () => render(<EditRecipeScreen navigation={nav} route={{ params: { recipeId: 7 } }} />);

it("shows a message and a back button when loading fails", async () => {
  mockRecipe = () => Promise.reject(new Error("db"));
  const screen = renderIt();
  await waitFor(() => screen.getByText("לא הצלחנו לטעון את המתכון"));
  fireEvent.press(screen.getByText("חזרה"));
  expect(nav.goBack).toHaveBeenCalled();
});

it("keeps fractions and the optional flag through an edit", async () => {
  mockRecipe = async () => ({
    id: 7,
    title: "עוגה",
    servings: 4,
    totalTime: "20",
    categoryNames: "",
    ingredients: JSON.stringify([
      { name: "קמח", quantity: 1.5, unit: "כוס", department: "יבשים ואפייה" },
      { name: "מלח", quantity: 0.5, unit: "כפית", optional: true, department: "תבלינים" },
    ]),
    instructions: JSON.stringify({ 1: "מערבבים." }),
    est_idx: "[1]",
  });
  const screen = renderIt();
  await waitFor(() => screen.getByDisplayValue(/קמח/));
  fireEvent.changeText(screen.getByDisplayValue(/קמח/), "¾ כפית מלח\n1½ כוסות קמח");
  fireEvent.press(screen.getByText("שמירה"));
  await waitFor(() => expect(mockUpdate).toHaveBeenCalled());
  const saved = JSON.parse(mockUpdate.mock.calls[0][1].ingredients);
  expect(saved[1]).toMatchObject({ name: "קמח", quantity: 1.5, department: "יבשים ואפייה" });
  expect(saved[0]).toMatchObject({ name: "מלח", quantity: 0.75, optional: true, department: "תבלינים" });
  expect(mockUpdate.mock.calls[0][1].estimatedIdx).toEqual([]); // the changed amount is no longer an estimate
});
