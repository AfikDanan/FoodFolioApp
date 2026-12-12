import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import HomeScreen from "../HomeScreen";

const row = (id, title) => ({
  id,
  title,
  servings: 4,
  totalTime: "60 דקות",
  categoryNames: "עיקריות",
  ingredients: "[]",
  instructions: JSON.stringify({ 1: "מבשלים." }),
  tags: "[]",
  est_idx: "[]",
});
let mockRows = [row(1, "פשטידה"), row(2, "קציצות")];

jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => mockRows) }));
jest.mock("../../util/planStore", () => ({
  loadPlan: jest.fn(async () => ({ plan: {}, prep: {} })),
  savePlan: jest.fn(),
  loadCookSession: jest.fn(async () => null),
}));
jest.mock("../../util/shopping", () => ({ loadShoppingList: jest.fn(async () => []) }));
jest.mock("../../util/mealSettings", () => ({ useMeals: () => ["צהריים", "ערב"] }));
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  return { useFocusEffect: (cb) => React.useEffect(cb, []), useIsFocused: () => true };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("../../components/RecipePickerSheet", () => () => null);

it("shows the plan-tonight empty state and navigates", async () => {
  const navigation = { navigate: jest.fn() };
  const screen = render(<HomeScreen navigation={navigation} />);
  await waitFor(() => expect(screen.getByText("✦ הציעו לי")).toBeTruthy());
  expect(screen.getByText("עוד לא הוחלט מה אוכלים הערב")).toBeTruthy();
  fireEvent.press(screen.getByText("יום בישול"));
  expect(navigation.navigate).toHaveBeenCalledWith("Meal Plan", expect.objectContaining({ openCookDay: expect.any(Number) }));
  fireEvent.press(screen.getByText("מבשלים עכשיו"));
  expect(navigation.navigate).toHaveBeenCalledWith("QuickCook");
});

it("quick-cook entry is a single pressable that navigates to QuickCook", async () => {
  const navigation = { navigate: jest.fn() };
  const screen = render(<HomeScreen navigation={navigation} />);
  await waitFor(() => expect(screen.getByTestId("home-quick-cook")).toBeTruthy());
  expect(screen.getByLabelText("מבשלים עכשיו")).toBeTruthy();
  fireEvent.press(screen.getByTestId("home-quick-cook"));
  expect(navigation.navigate).toHaveBeenCalledWith("QuickCook");
});
