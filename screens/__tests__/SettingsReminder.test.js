import React from "react";
import { render, fireEvent, waitFor } from "@testing-library/react-native";
import SettingsScreen from "../SettingsScreen";

jest.mock("../../util/reminders", () => ({
  cancelCookReminder: jest.fn(async () => {}),
  scheduleCookReminder: jest.fn(async () => null),
  sessionStartAt: jest.fn(() => null),
}));
jest.mock("../../util/planStore", () => ({ loadCookSession: jest.fn(async () => null) }));
jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => []) }));
jest.mock("../../util/prefs", () => {
  const actual = jest.requireActual("../../util/prefs");
  const prefs = actual.normalizePrefs({ reminder: { on: true, lead: 15 } });
  return {
    ...actual,
    usePrefs: () => prefs,
    getPrefs: () => prefs,
    saveReminder: jest.fn(async () => {}),
    saveKitchen: jest.fn(async () => {}),
    saveDiet: jest.fn(async () => {}),
    savePrefs: jest.fn(async () => {}),
  };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const { cancelCookReminder } = require("../../util/reminders");

beforeEach(() => cancelCookReminder.mockClear());

it("turning reminders off also cancels a quick-cook reminder", async () => {
  const screen = render(<SettingsScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
  fireEvent.press(screen.getByText("תזכורת לפני שמתחילים לבשל"));
  await waitFor(() => expect(cancelCookReminder).toHaveBeenCalledWith("quick"));
});

it("changing the lead time cancels a quick-cook reminder", async () => {
  const screen = render(<SettingsScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
  fireEvent.press(screen.getByText("30 דק׳ לפני"));
  await waitFor(() => expect(cancelCookReminder).toHaveBeenCalledWith("quick"));
});
