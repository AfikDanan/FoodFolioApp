// Yoga's wasm loads on the first layout; a slow machine needs more than the default 5s.
jest.setTimeout(30000);
// The prep phase laid out as the phone does (Yoga): the rows and the footer buttons are on screen.
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return { useFocusEffect: (cb) => useEffect(cb, [cb]) };
});
jest.mock("../../util/timerAlerts", () => ({
  scheduleTimerAlert: jest.fn(), cancelTimerAlert: jest.fn(), cancelAllTimerAlerts: jest.fn(), warnIfSilent: jest.fn(), setCookingScreenActive: jest.fn(),
}));
jest.mock("../../util/reminders", () => ({ cancelCookReminder: jest.fn(async () => {}), scheduleCookReminder: jest.fn(), reminderTime: () => null }));
jest.mock("../../util/planStore", () => ({ loadCookRun: jest.fn(async () => null), saveCookRun: jest.fn(async () => {}) }));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  const prefs = normalizePrefs(null);
  return { usePrefs: () => prefs, getPrefs: () => prefs };
});
const ing = (name, quantity, unit) => ({ name, quantity, unit, department: "פירות וירקות" });
const mockRows = [
  { id: 1, title: "עוף", servings: 4, totalTime: "60 דקות", categoryNames: "עיקריות", tags: "[]", est_idx: "[]",
    ingredients: JSON.stringify([ing("שום", 6, "שן"), ing("תפוחי אדמה", 6, "יחידה"), ing("לימון", 2, "יחידה"), ing("בצל", 3, "יחידה"), ing("גזר", 4, "יחידה"), ing("סלרי", 2, "יחידה"), ing("פטרוזיליה", 1, "צרור")]),
    instructions: JSON.stringify({ 1: "קוצצים בצל וגזר לקוביות.", 2: "פורסים סלרי ופטרוזיליה.", 3: "מקלפים שום וחותכים תפוחי אדמה לרבעים.", 4: "סוחטים לימון ואופים 60 דקות." }) },
];
jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => mockRows) }));

import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import CookTogetherScreen from "../CookTogetherScreen";
import { nativeLayout, layoutOf, expectOnScreen } from "../../testing/nativeLayout";

const SIZE = { width: 393, height: 852 };

beforeEach(() =>
  jest.useFakeTimers({
    now: new Date(2026, 11, 12, 12, 0, 0),
    doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "performance", "hrtime", "requestIdleCallback", "cancelIdleCallback"],
  })
);
afterEach(() => jest.useRealTimers());

it("draws the prep title, the first rows and both footer buttons inside the screen", async () => {
  const nav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
  const screen = render(<CookTogetherScreen navigation={nav} route={{ params: { dishes: [{ id: 1, servings: 4 }] } }} />);
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  fireEvent.press(screen.getByText("מתחילים לבשל"));
  await waitFor(() => expect(screen.getByText("מוכן, מתחילים לבשל")).toBeTruthy());
  const L = await nativeLayout(screen.toJSON(), SIZE);
  for (const el of [
    screen.getByLabelText("יציאה מהבישול"),
    screen.getByText("הכנה מקדימה"),
    screen.getByLabelText("שום"),
    screen.getByText("מוכן, מתחילים לבשל"),
    screen.getByText("לדלג"),
  ]) {
    expectOnScreen(L, el);
  }
  // the footer stays at the bottom (above the safe area) while the list scrolls under it
  const ready = layoutOf(L, screen.getByText("מוכן, מתחילים לבשל")).frame;
  expect(ready.y + ready.height).toBeLessThanOrEqual(SIZE.height - 34);
  expect(ready.y).toBeGreaterThan(SIZE.height / 2);
  const skip = layoutOf(L, screen.getByText("לדלג")).frame;
  const row = layoutOf(L, screen.getByLabelText("שום")).frame;
  expect(row.height).toBeGreaterThan(40);
  expect(row.y + row.height).toBeLessThanOrEqual(ready.y);
  // right-to-left: the main button starts on the right, "skip" sits left of it
  expect(skip.x + skip.width).toBeLessThanOrEqual(ready.x + 1);
});
