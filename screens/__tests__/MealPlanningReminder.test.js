import React from "react";
import { AccessibilityInfo } from "react-native";
import { render, screen, act, fireEvent } from "@testing-library/react-native";
import MealPlanningScreen from "../MealPlanningScreen";
import { syncDayReminder } from "../../util/reminders";
import { loadPlan, savePlan } from "../../util/planStore";

const mockToast = jest.fn();
let mockPrefs = { reminder: { on: true, lead: 30 } };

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
jest.mock("../../util/reminders", () => ({ syncDayReminder: jest.fn() }));
jest.mock("../../util/mealSettings", () => ({ useMeals: () => ["בוקר", "צהריים", "ערב"] }));
jest.mock("../../util/prefs", () => ({ getPrefs: () => mockPrefs }));
jest.mock("../../util/shopping", () => ({ addToShoppingList: jest.fn(), recipeToShoppingItems: jest.fn(() => []) }));
jest.mock("../../components/UI/kit", () => ({
  ...jest.requireActual("../../components/UI/kit"),
  RecipeImage: () => null,
  useToast: () => mockToast,
}));
jest.mock("../../components/RecipePickerSheet", () => () => null);
jest.mock("../../components/AutoFillSheet", () => ({ __esModule: true, default: () => null, DEFAULT_FILL_OPTIONS: {} }));
jest.mock("../../components/BatchCooking", () => {
  const { TouchableOpacity, Text } = require("react-native");
  return ({ onSave }) => (
    <TouchableOpacity onPress={() => onSave({ plan: { a: 1 }, prep: {}, session: { slots: [] } })}>
      <Text>save-day</Text>
    </TouchableOpacity>
  );
});

beforeEach(() => {
  mockToast.mockClear();
  mockPrefs = { reminder: { on: true, lead: 30 } };
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() });
});

const saveDay = async () => {
  render(<MealPlanningScreen navigation={{ navigate: jest.fn() }} route={{ params: { openCookDay: 1 } }} />);
  await act(async () => {});
  fireEvent.press(screen.getByText("save-day"));
  await act(async () => {});
};

it("tells the user when the reminder could not be set although reminders are on", async () => {
  syncDayReminder.mockResolvedValue(null);
  await saveDay();
  expect(mockToast).toHaveBeenCalledWith("לא הצלחנו לקבוע תזכורת. בדקו שההתראות מאושרות");
});

it("stays quiet about the reminder when reminders are off", async () => {
  mockPrefs = { reminder: { on: false } };
  syncDayReminder.mockResolvedValue(null);
  await saveDay();
  expect(mockToast).not.toHaveBeenCalledWith("לא הצלחנו לקבוע תזכורת. בדקו שההתראות מאושרות");
});

it("announces the reminder time when it is set", async () => {
  syncDayReminder.mockResolvedValue(new Date(2026, 11, 14, 17, 30));
  await saveDay();
  expect(mockToast).toHaveBeenCalledWith("נזכיר לך ב־17:30 להתחיל לבשל");
});

it("shows an error with a retry, and saves nothing, when the saved plan cannot be read", async () => {
  savePlan.mockClear();
  loadPlan.mockRejectedValueOnce(new Error("db"));
  render(<MealPlanningScreen navigation={{ navigate: jest.fn() }} route={{ params: {} }} />);
  await act(async () => {});
  expect(screen.getByText("לא הצלחנו לטעון את לוח הארוחות")).toBeTruthy();
  fireEvent.press(screen.getByText("ניסיון חוזר"));
  await act(async () => {});
  expect(screen.queryByText("לא הצלחנו לטעון את לוח הארוחות")).toBeNull();
  expect(savePlan).not.toHaveBeenCalled();
});
