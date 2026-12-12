import React from "react";
import { AccessibilityInfo, Animated } from "react-native";
import { render, screen, act, fireEvent } from "@testing-library/react-native";
import MealPlanningScreen from "../MealPlanningScreen";

jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return { useFocusEffect: (cb) => useEffect(cb, []) };
});
jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => []) }));
jest.mock("../../util/planStore", () => ({
  loadPlan: jest.fn(async () => ({ plan: {}, prep: {} })),
  savePlan: jest.fn(async () => {}),
  loadCookSession: jest.fn(async () => null),
  saveCookSession: jest.fn(async (s) => s),
}));
jest.mock("../../util/reminders", () => ({ syncDayReminder: jest.fn(async () => null) }));
jest.mock("../../util/mealSettings", () => ({ useMeals: () => ["בוקר", "צהריים", "ערב"] }));
jest.mock("../../util/prefs", () => ({ getPrefs: () => ({}) }));
jest.mock("../../util/shopping", () => ({ addToShoppingList: jest.fn(), recipeToShoppingItems: jest.fn(() => []) }));
jest.mock("../../components/UI/kit", () => ({
  ...jest.requireActual("../../components/UI/kit"),
  RecipeImage: () => null,
  useToast: () => jest.fn(),
}));
jest.mock("../../components/RecipePickerSheet", () => () => null);
jest.mock("../../components/AutoFillSheet", () => ({ __esModule: true, default: () => null, DEFAULT_FILL_OPTIONS: {} }));
// The sheet's content is irrelevant here: one button stands in for "לבשל כבר עכשיו".
jest.mock("../../components/BatchCooking", () => {
  const { TouchableOpacity, Text } = require("react-native");
  return ({ onCookNow }) => (
    <TouchableOpacity onPress={() => onCookNow({ picks: [{ id: 1 }], people: 4 })}>
      <Text>cook-now</Text>
    </TouchableOpacity>
  );
});

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() });
});
afterEach(() => jest.restoreAllMocks());

it("cook now navigates to CookTogether only after the cooking-day sheet has closed", async () => {
  const callbacks = [];
  const stub = () => ({ start: (cb) => cb && callbacks.push(cb), stop: jest.fn() });
  jest.spyOn(Animated, "timing").mockImplementation(stub);
  jest.spyOn(Animated, "spring").mockImplementation(stub);
  const navigation = { navigate: jest.fn() };
  render(<MealPlanningScreen navigation={navigation} route={{ params: { openCookDay: 1 } }} />);
  await act(async () => {});
  fireEvent.press(screen.getByText("cook-now"));
  await act(async () => {});
  expect(navigation.navigate).not.toHaveBeenCalled(); // the sheet's Modal is still on screen
  act(() => callbacks.forEach((cb) => cb({ finished: true })));
  expect(screen.queryByText("cook-now")).toBeNull();
  expect(navigation.navigate).toHaveBeenCalledTimes(1);
  expect(navigation.navigate).toHaveBeenCalledWith("CookTogether", { fromCookDay: true, picks: [{ id: 1 }], people: 4 });
});

it("a cook-now still pending when the sheet is reopened does not fire on a later close", async () => {
  const callbacks = [];
  const stub = () => ({ start: (cb) => cb && callbacks.push(cb), stop: jest.fn() });
  jest.spyOn(Animated, "timing").mockImplementation(stub);
  jest.spyOn(Animated, "spring").mockImplementation(stub);
  const navigation = { navigate: jest.fn() };
  render(<MealPlanningScreen navigation={navigation} route={{ params: { openCookDay: 1 } }} />);
  await act(async () => {});
  fireEvent.press(screen.getByText("cook-now")); // starts the fade-out
  await act(async () => {});
  fireEvent.press(screen.getByText("יום בישול")); // reopen before the fade finishes
  await act(async () => {});
  act(() => callbacks.splice(0).forEach((cb) => cb({ finished: false }))); // interrupted fade: stays open
  expect(screen.queryByText("cook-now")).toBeTruthy();
  fireEvent.press(screen.getByText("לפי ימים")); // normal close
  await act(async () => {});
  act(() => callbacks.splice(0).forEach((cb) => cb({ finished: true })));
  expect(screen.queryByText("cook-now")).toBeNull();
  expect(navigation.navigate).not.toHaveBeenCalled();
});
