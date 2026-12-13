// The consent screen in front of the app: first run, a new policy version, and what it unlocks.
import React from "react";
import { render, waitFor, fireEvent, act } from "@testing-library/react-native";
import { Text } from "react-native";
import App from "../App";
import { POLICY_VERSION } from "../constants/privacyPolicy";

const mockStore = {};
jest.mock("expo-font", () => ({ useFonts: jest.fn(() => [true, null]), isLoaded: () => true, loadAsync: jest.fn(async () => {}) }));
jest.mock("@expo-google-fonts/heebo", () => ({}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-constants", () => ({ appOwnership: "expo", expoConfig: { version: "1.0.0" } }));
jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-share-intent", () => ({
  ShareIntentProvider: ({ children }) => children,
  useShareIntentContext: () => ({ hasShareIntent: false }),
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-navigation/native", () => ({
  NavigationContainer: ({ children }) => {
    const { Text } = require("react-native");
    return (
      <>
        <Text>האפליקציה</Text>
        {children}
      </>
    );
  },
  createNavigationContainerRef: () => ({ navigate: jest.fn(), getCurrentRoute: jest.fn() }),
}));
jest.mock("@react-navigation/stack", () => ({
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null }),
  CardStyleInterpolators: {},
}));
jest.mock("../util/database", () => ({
  initDB: jest.fn(async () => {}),
  getMeta: jest.fn(async (k) => mockStore[k] ?? null),
  setMeta: jest.fn(async (k, v) => {
    mockStore[k] = v;
  }),
}));
jest.mock("../util/shopping", () => ({ loadShoppingList: jest.fn(async () => []) }));
jest.mock("../util/mealSettings", () => ({ loadMeals: jest.fn(async () => {}) }));
jest.mock("../util/timerAlerts", () => ({ notificationBehavior: jest.fn() }));
jest.mock("../util/share", () => ({ splitShared: jest.fn() }));
jest.mock("../util/importQueue", () => ({ enqueueShare: jest.fn(), startImportQueue: jest.fn(() => () => {}) }));
jest.mock("../util/importAlerts", () => ({ askImportPermission: jest.fn(async () => true) }));
jest.mock("../util/appTask", () => ({ moveToBack: jest.fn() }));
jest.mock("../components/CaptionReaderHost", () => () => null);
jest.mock("../components/NotificationRouter", () => () => null);
jest.mock("../components/MyTabs", () => () => null);
jest.mock("../screens/EditRecipeScreen", () => () => null);
jest.mock("../screens/RecipeDetailScreen", () => () => null);
jest.mock("../screens/CookingModeScreen", () => () => null);
jest.mock("../screens/CookTogetherScreen", () => () => null);
jest.mock("../screens/QuickCookScreen", () => () => null);
jest.mock("../screens/AddRecipeScreen", () => () => null);
jest.mock("../screens/AddCategory/AddCategoryScreen", () => () => null);
jest.mock("../screens/SettingsScreen", () => () => null);

const telemetry = require("../util/telemetry");
const prefsModule = require("../util/prefs");
const { startImportQueue } = require("../util/importQueue");
const { needsConsent } = require("../util/privacyConsent");

const sentEvents = () => global.fetch.mock.calls.flatMap((c) => JSON.parse(c[1].body).batch.map((e) => e.event));
const stored = () => JSON.parse(mockStore.prefs);

beforeEach(() => {
  for (const k of Object.keys(mockStore)) delete mockStore[k];
  jest.spyOn(console, "warn").mockImplementation(() => {});
  global.fetch = jest.fn(async () => ({ ok: true, status: 200 }));
  telemetry.__setTestConfig({ key: "phc_test", platform: "android", force: true });
  startImportQueue.mockClear();
});
afterEach(() => {
  telemetry.__setTestConfig({});
  jest.restoreAllMocks();
});

it("shows the consent screen on a fresh install, sends nothing, and keeps the app behind it", async () => {
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("הפרטיות שלכם")).toBeTruthy());
  expect(screen.getByText("לפני שמתחילים, בקצרה מה קורה למידע שלכם ב-FoodFolio.")).toBeTruthy();
  expect(screen.queryByText("האפליקציה")).toBeNull();
  expect(screen.getByText(`בלחיצה אתם מאשרים את מדיניות הפרטיות (גרסה ${POLICY_VERSION}).\nאפשר לשנות את שיתוף הנתונים בכל רגע בהגדרות.`)).toBeTruthy();
  await act(async () => {
    await telemetry.flush();
  });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(startImportQueue).not.toHaveBeenCalled();
  expect(mockStore.telemetry_id).toBeUndefined();
});

it("accepting saves the version and date, starts the app, the import queue and telemetry (app_installed)", async () => {
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("מסכימים וממשיכים")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "מסכימים וממשיכים" }));
  await waitFor(() => expect(screen.getByText("האפליקציה")).toBeTruthy());
  expect(stored().privacyConsent.version).toBe(POLICY_VERSION);
  expect(Date.parse(stored().privacyConsent.at)).not.toBeNaN();
  expect(stored().telemetry).toBe(true);
  expect(needsConsent()).toBe(false);
  expect(startImportQueue).toHaveBeenCalled();
  await act(async () => {
    await telemetry.flush();
  });
  await waitFor(() => expect(sentEvents()).toEqual(["app_installed", "app_opened"]));
});

it("switching usage data off on the consent screen is saved and nothing is sent", async () => {
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("מסכימים וממשיכים")).toBeTruthy());
  fireEvent.press(screen.getByRole("switch", { name: "נתוני שימוש אנונימיים" }));
  fireEvent.press(screen.getByText("מסכימים וממשיכים"));
  await waitFor(() => expect(screen.getByText("האפליקציה")).toBeTruthy());
  expect(stored().telemetry).toBe(false);
  expect(stored().privacyConsent.version).toBe(POLICY_VERSION);
  await act(async () => {
    await telemetry.flush();
  });
  expect(global.fetch).not.toHaveBeenCalled();
});

it("an older approved version asks again, with the update subtitle", async () => {
  mockStore.prefs = JSON.stringify({ telemetry: false, privacyConsent: { version: "0.9", at: "2026-01-01T10:00:00.000Z" } });
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("הפרטיות שלכם")).toBeTruthy());
  expect(screen.getByText("עדכנו את מדיניות הפרטיות.")).toBeTruthy();
  expect(screen.queryByText("לפני שמתחילים, בקצרה מה קורה למידע שלכם ב-FoodFolio.")).toBeNull();
  // the earlier choice is the default of the switch
  expect(screen.getByRole("switch", { name: "נתוני שימוש אנונימיים" }).props.accessibilityState.checked).toBe(false);
  expect(needsConsent()).toBe(true);
  await act(async () => {
    await telemetry.flush();
  });
  expect(global.fetch).not.toHaveBeenCalled();
});

it("opens the full policy in a sheet that can be closed", async () => {
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("לקריאת מדיניות הפרטיות המלאה")).toBeTruthy());
  fireEvent.press(screen.getByText("לקריאת מדיניות הפרטיות המלאה"));
  await waitFor(() => expect(screen.getByText("1. מי אנחנו")).toBeTruthy());
  fireEvent.press(screen.getByRole("button", { name: "סגירה" }));
  await waitFor(() => expect(screen.queryByText("1. מי אנחנו")).toBeNull());
});

it("an already approved current version goes straight to the app and telemetry starts", async () => {
  mockStore.prefs = JSON.stringify({ privacyConsent: { version: POLICY_VERSION, at: "2026-12-13T10:00:00.000Z" } });
  const screen = render(<App />);
  await waitFor(() => expect(screen.getByText("האפליקציה")).toBeTruthy());
  expect(screen.queryByText("הפרטיות שלכם")).toBeNull();
  await act(async () => {
    await telemetry.flush();
  });
  await waitFor(() => expect(sentEvents()).toContain("app_installed"));
});
