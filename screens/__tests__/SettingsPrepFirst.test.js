import React from "react";
import { render, fireEvent } from "@testing-library/react-native";
import SettingsScreen from "../SettingsScreen";

jest.mock("../../util/reminders", () => ({
  cancelCookReminder: jest.fn(async () => {}),
  scheduleCookReminder: jest.fn(async () => null),
  sessionStartAt: jest.fn(() => null),
}));
jest.mock("../../util/planStore", () => ({ loadCookSession: jest.fn(async () => null) }));
jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => []) }));
const mockPrefs = { value: null };
jest.mock("../../util/prefs", () => {
  const actual = jest.requireActual("../../util/prefs");
  return {
    ...actual,
    usePrefs: () => mockPrefs.value,
    getPrefs: () => mockPrefs.value,
    saveReminder: jest.fn(async () => {}),
    saveKitchen: jest.fn(async () => {}),
    saveDiet: jest.fn(async () => {}),
    savePrefs: jest.fn(async () => {}),
  };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const { savePrefs, normalizePrefs } = require("../../util/prefs");
const nav = { navigate: jest.fn(), goBack: jest.fn() };

beforeEach(() => savePrefs.mockClear());

it("shows the prep row in the cooking section, on by default, and switches it off", () => {
  mockPrefs.value = normalizePrefs(null);
  const screen = render(<SettingsScreen navigation={nav} />);
  expect(screen.getByText("חיתוך ומדידה של כל המנות פעם אחת, לפני שמדליקים אש")).toBeTruthy();
  expect(screen.getByLabelText("הכנה מקדימה לפני הבישול").props.accessibilityState).toMatchObject({ checked: true });
  fireEvent.press(screen.getByText("הכנה מקדימה לפני הבישול"));
  expect(savePrefs).toHaveBeenCalledWith({ prepFirst: false });
});

it("switching it on again saves true", () => {
  mockPrefs.value = normalizePrefs({ prepFirst: false });
  const screen = render(<SettingsScreen navigation={nav} />);
  expect(screen.getByLabelText("הכנה מקדימה לפני הבישול").props.accessibilityState).toMatchObject({ checked: false });
  fireEvent.press(screen.getByLabelText("הכנה מקדימה לפני הבישול"));
  expect(savePrefs).toHaveBeenCalledWith({ prepFirst: true });
});
