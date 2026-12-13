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
jest.mock("../../util/telemetry", () => ({ setTelemetryEnabled: jest.fn() }));
jest.mock("../../util/prefs", () => {
  const actual = jest.requireActual("../../util/prefs");
  const prefs = actual.normalizePrefs(null);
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

const { savePrefs } = require("../../util/prefs");
const { setTelemetryEnabled } = require("../../util/telemetry");

it("the privacy row switches anonymous usage data off", () => {
  const screen = render(<SettingsScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} />);
  expect(screen.getByText("פרטיות")).toBeTruthy();
  fireEvent.press(screen.getByText("שיתוף נתוני שימוש אנונימיים"));
  expect(savePrefs).toHaveBeenCalledWith({ telemetry: false });
  expect(setTelemetryEnabled).toHaveBeenCalledWith(false);
});
