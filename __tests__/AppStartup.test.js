import React from "react";
import { Text } from "react-native";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import App, { NavigatorBoundary } from "../App";
import { initDB } from "../util/database";
import { useFonts } from "expo-font";

jest.mock("expo-font", () => ({ useFonts: jest.fn() }));
jest.mock("@expo-google-fonts/heebo", () => ({}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-constants", () => ({ appOwnership: "expo" }));
jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-share-intent", () => ({
  ShareIntentProvider: ({ children }) => children,
  useShareIntentContext: () => ({ hasShareIntent: false }),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-navigation/native", () => ({
  NavigationContainer: ({ children }) => children,
  createNavigationContainerRef: () => ({ navigate: jest.fn() }),
}));
jest.mock("@react-navigation/stack", () => ({
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null }),
  CardStyleInterpolators: {},
}));
jest.mock("../util/database", () => ({ initDB: jest.fn() }));
jest.mock("../util/shopping", () => ({ loadShoppingList: jest.fn(async () => []) }));
jest.mock("../util/mealSettings", () => ({ loadMeals: jest.fn(async () => {}) }));
jest.mock("../util/prefs", () => ({
  loadPrefs: jest.fn(async () => {}),
  getPrefs: () => ({ telemetry: true, privacyConsent: { version: "1.0", at: "2026-12-13T10:00:00.000Z" } }),
}));
jest.mock("../util/timerAlerts", () => ({ notificationBehavior: jest.fn() }));
jest.mock("../util/share", () => ({ splitShared: jest.fn() }));
jest.mock("../components/CaptionReaderHost", () => () => null);
jest.mock("../util/importQueue", () => ({
  enqueueShare: jest.fn(),
  startImportQueue: jest.fn(() => () => {}),
  listJobs: jest.fn(async () => []),
  retryJob: jest.fn(),
  removeJob: jest.fn(),
}));
jest.mock("../util/importAlerts", () => ({ askImportPermission: jest.fn(async () => true) }));
jest.mock("../util/appTask", () => ({ moveToBack: jest.fn(() => false) }));
jest.mock("../components/MyTabs", () => () => null);
jest.mock("../screens/EditRecipeScreen", () => () => null);
jest.mock("../screens/RecipeDetailScreen", () => () => null);
jest.mock("../screens/CookingModeScreen", () => () => null);
jest.mock("../screens/CookTogetherScreen", () => () => null);
jest.mock("../screens/QuickCookScreen", () => () => null);
jest.mock("../screens/AddRecipeScreen", () => () => null);
jest.mock("../screens/AddCategory/AddCategoryScreen", () => () => null);
jest.mock("../screens/SettingsScreen", () => () => null);

beforeEach(() => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  useFonts.mockReturnValue([true, null]);
  initDB.mockReset();
});
afterEach(() => jest.restoreAllMocks());

it("shows an error with a retry when the database fails, and starts after a retry", async () => {
  initDB.mockRejectedValueOnce(new Error("db")).mockResolvedValue(undefined);
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("לא הצלחנו לפתוח את האפליקציה")).toBeTruthy());
  expect(screen.queryByText("טוען...")).toBeNull();
  fireEvent.press(screen.getByText("ניסיון חוזר"));
  await waitFor(() => expect(screen.queryByText("לא הצלחנו לפתוח את האפליקציה")).toBeNull());
  expect(initDB).toHaveBeenCalledTimes(2);
});

it("carries on with system fonts when only the fonts fail", async () => {
  useFonts.mockReturnValue([false, new Error("font")]);
  initDB.mockResolvedValue(undefined);
  const screen = render(<App />);
  await waitFor(() => expect(screen.queryByText("טוען...")).toBeNull());
  expect(screen.queryByText("לא הצלחנו לפתוח את האפליקציה")).toBeNull();
});

it("the boundary offers going back to the start after a crash", () => {
  let crash = true;
  const Bomb = () => {
    if (crash) throw new Error("boom");
    return <Text>ok</Text>;
  };
  const onReset = jest.fn();
  const screen = render(<NavigatorBoundary onReset={onReset}><Bomb /></NavigatorBoundary>);
  expect(screen.getByText("משהו השתבש")).toBeTruthy();
  crash = false;
  fireEvent.press(screen.getByText("חזרה להתחלה"));
  expect(screen.getByText("ok")).toBeTruthy();
  expect(onReset).toHaveBeenCalled();
});
