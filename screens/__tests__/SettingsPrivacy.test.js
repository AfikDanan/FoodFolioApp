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
jest.mock("../../util/telemetry", () => ({ setTelemetryEnabled: jest.fn(), getTelemetryId: jest.fn(async () => "a7f3c2e9-41b0-4d5e-9c11-0123456789ab") }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("../../components/UI/kit", () => {
  const toast = jest.fn();
  return { ...jest.requireActual("../../components/UI/kit"), useToast: () => toast, __toast: toast };
});
jest.mock("../../util/prefs", () => {
  const actual = jest.requireActual("../../util/prefs");
  const prefs = actual.normalizePrefs({ privacyConsent: { version: "1.0", at: "2026-12-13T10:00:00.000Z" } });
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

const nav = () => ({ navigate: jest.fn(), goBack: jest.fn() });

it("the policy row shows the approved version and date and opens the policy", () => {
  const navigation = nav();
  const screen = render(<SettingsScreen navigation={navigation} />);
  expect(screen.getByText("אישרתם גרסה 1.0 ב-13.12.2026")).toBeTruthy();
  fireEvent.press(screen.getByText("מדיניות פרטיות"));
  expect(navigation.navigate).toHaveBeenCalledWith("PrivacyPolicy");
});

it("the anonymous id row copies the id and says so", async () => {
  const Clipboard = require("expo-clipboard");
  const screen = render(<SettingsScreen navigation={nav()} />);
  await waitFor(() => expect(screen.getByText("a7f3c2e9-41b0")).toBeTruthy());
  expect(screen.getByText("לבקשה למחיקת נתוני שימוש, שלחו לנו את המזהה האנונימי.")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("העתקת המזהה האנונימי"));
  await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith("a7f3c2e9-41b0-4d5e-9c11-0123456789ab"));
  await waitFor(() => expect(require("../../components/UI/kit").__toast).toHaveBeenCalledWith("המזהה הועתק"));
});
