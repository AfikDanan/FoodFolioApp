// The cooking flows through REAL navigation (NavigationContainer + stack): Home, the picker, the plan and the week.
// Only the database (an in-memory map), notifications and the native-only modules are mocked.
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("../../util/timerAlerts", () => ({
  scheduleTimerAlert: jest.fn(),
  cancelTimerAlert: jest.fn(),
  cancelAllTimerAlerts: jest.fn(),
  warnIfSilent: jest.fn(),
  setCookingScreenActive: jest.fn(),
}));
jest.mock("../../util/reminders", () => ({
  cancelCookReminder: jest.fn(async () => {}),
  scheduleCookReminder: jest.fn(async () => "id"),
  syncDayReminder: jest.fn(async () => null),
  syncPlannedReminder: jest.fn(async () => null),
  reminderTime: ({ startAt, lead, now }) => {
    const at = new Date(startAt.getTime() - (Number(lead) || 0) * 60000);
    return at.getTime() > now.getTime() ? at : null;
  },
}));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  const prefs = normalizePrefs(null);
  return { usePrefs: () => prefs, getPrefs: () => prefs };
});
jest.mock("../../util/mealSettings", () => ({ useMeals: () => ["צהריים", "ערב"] }));

const mockMeta = new Map();
const mockRow = (id, title) => ({
  id, title, servings: 4, totalTime: "60 דקות", categoryNames: "עיקריות", ingredients: "[]",
  instructions: JSON.stringify({ 1: "קוצצים את הבצל.", 2: "מטגנים במחבת." }), tags: "[]", est_idx: "[]",
});
const mockRows = [mockRow(1, "פשטידה"), mockRow(2, "קציצות"), mockRow(3, "מג׳דרה"), mockRow(4, "סלק")];
jest.mock("../../util/database", () => ({
  fetchAllRecipesWithCategories: jest.fn(async () => mockRows),
  getMeta: jest.fn(async (k) => (mockMeta.has(k) ? mockMeta.get(k) : null)),
  setMeta: jest.fn(async (k, v) => void mockMeta.set(k, v)),
  fetchMealPlan: jest.fn(async () => []),
  replaceMealPlan: jest.fn(async () => {}),
}));

import "react-native-gesture-handler/jestSetup";
import React from "react";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
import HomeScreen from "../HomeScreen";
import QuickCookScreen from "../QuickCookScreen";
import CookTogetherScreen from "../CookTogetherScreen";
import MealPlanningScreen from "../MealPlanningScreen";
import { loadPlannedCook } from "../../util/planStore";
import { syncPlannedReminder, cancelCookReminder } from "../../util/reminders";

const Stack = createStackNavigator();
const App = ({ initial = "Home" }) => (
  <NavigationContainer>
    <Stack.Navigator initialRouteName={initial} screenOptions={{ headerShown: false, animation: "none" }}>
      <Stack.Screen name="Home" component={HomeScreen} />
      <Stack.Screen name="QuickCook" component={QuickCookScreen} />
      <Stack.Screen name="CookTogether" component={CookTogetherScreen} />
      <Stack.Screen name="Meal Plan" component={MealPlanningScreen} />
    </Stack.Navigator>
  </NavigationContainer>
);

// Saturday 12 Dec 2026, noon. Only the clock is faked, timers stay real so waitFor works.
beforeEach(() => {
  mockMeta.clear();
  jest.clearAllMocks();
  jest.useFakeTimers({
    now: new Date(2026, 11, 12, 12, 0, 0),
    doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "performance", "hrtime", "requestIdleCallback", "cancelIdleCallback"],
  });
});
afterEach(() => jest.useRealTimers());

const openPicker = async () => {
  render(<App />);
  await waitFor(() => expect(screen.getByTestId("home-quick-cook")).toBeTruthy());
  expect(screen.getByText("בחר מתכונים לבישול")).toBeTruthy();
  expect(screen.getByText("מתכון אחד או כמה, עכשיו או ביום אחר")).toBeTruthy();
  fireEvent.press(screen.getByTestId("home-quick-cook"));
  await waitFor(() => expect(screen.getByLabelText("חיפוש מתכון")).toBeTruthy());
  await waitFor(() => expect(screen.getByLabelText("✦ מוצע לצהריים")).toBeTruthy()); // the shared recipes page, in pick mode
};

it("Home -> pick two recipes -> cook now -> the plan lists both", async () => {
  await openPicker();
  await waitFor(() => expect(screen.getByLabelText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getByLabelText("פשטידה"));
  fireEvent.press(screen.getByLabelText("קציצות"));
  fireEvent.press(screen.getByText("מבשלים עכשיו"));
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  expect(screen.getByText(/2 מתכונים$/)).toBeTruthy();
  expect(screen.getAllByText("פשטידה").length).toBeGreaterThan(0);
  expect(screen.getAllByText("קציצות").length).toBeGreaterThan(0);
});

it("picks a day with a finish time, lands on Home with the planned card, then starts it", async () => {
  await openPicker();
  await waitFor(() => expect(screen.getByLabelText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getByLabelText("פשטידה"));
  fireEvent.press(screen.getByLabelText("קציצות"));
  fireEvent.press(screen.getByText("בוחרים יום"));
  await waitFor(() => expect(screen.getByText("מתי מבשלים?")).toBeTruthy());
  fireEvent.press(screen.getByText("מחר"));
  fireEvent.press(screen.getByText("לסיים עד"));
  expect(screen.getByText("19:00")).toBeTruthy();
  fireEvent.press(screen.getByText("שמירה למחר"));

  // the sheet closes, then back to Home with the card
  await waitFor(() => expect(screen.getByTestId("home-planned")).toBeTruthy());
  expect(screen.getByText("מתוכנן למחר · 2 מתכונים")).toBeTruthy();
  expect(screen.getByText("מוכן ב־19:00")).toBeTruthy();
  expect(screen.getByTestId("home-quick-cook")).toBeTruthy(); // a new pick stays possible
  expect(await loadPlannedCook()).toEqual({
    date: "2026-12-13", finishBy: "19:00", items: [{ id: 1, servings: 4 }, { id: 2, servings: 4 }], at: expect.any(Number),
  });
  expect(syncPlannedReminder).toHaveBeenCalled();

  fireEvent.press(within(screen.getByTestId("home-planned")).getByText("מתחילים לבשל"));
  // Home stays mounted under the plan, so look for the plan's own controls
  await waitFor(() => expect(screen.getByLabelText("יציאה מהבישול")).toBeTruthy());
  expect(screen.getByText("מוכן ב־19:00")).toBeTruthy(); // the plan counts back from the planned finish
  expect(screen.queryByTestId("home-planned")).toBeNull(); // the stack (detached) no longer draws Home under the plan
  expect(screen.getByText(/^מתחילים \d\d:\d\d · 2 מתכונים$/)).toBeTruthy();
  expect(screen.getByLabelText("פחות מנות, פשטידה")).toBeTruthy();
  expect(screen.getByLabelText("פחות מנות, קציצות")).toBeTruthy();
  await waitFor(async () => expect(await loadPlannedCook()).toBeNull()); // started: the plan is done
});

it("saving without a finish time says so and the card lists the dishes; cancelling clears it", async () => {
  await openPicker();
  await waitFor(() => expect(screen.getByLabelText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getByLabelText("פשטידה"));
  fireEvent.press(screen.getByText("בוחרים יום"));
  await waitFor(() => expect(screen.getByText("מתי מבשלים?")).toBeTruthy());
  fireEvent.press(screen.getByText("שמירה להיום"));
  await waitFor(() => expect(screen.getByTestId("home-planned")).toBeTruthy());
  expect(screen.getByText("מתוכנן להיום · מתכון אחד")).toBeTruthy();
  fireEvent.press(screen.getByText("ביטול"));
  await waitFor(() => expect(screen.queryByTestId("home-planned")).toBeNull());
  expect(await loadPlannedCook()).toBeNull();
  expect(cancelCookReminder).toHaveBeenCalledWith("quick");
});

it("the picker with nothing picked is not a dead end: the list is there and so is the note", async () => {
  await openPicker();
  await waitFor(() => expect(screen.getByLabelText("פשטידה")).toBeTruthy());
  expect(screen.getByText("בחרו מתכון אחד או יותר")).toBeTruthy();
  expect(screen.queryByText("מבשלים עכשיו")).toBeNull();
  fireEvent.press(screen.getByLabelText("פשטידה"));
  expect(screen.getByText("מבשלים עכשיו")).toBeTruthy();
  expect(screen.getByText("בוחרים יום")).toBeTruthy();
});

it("an empty plan offers the picker", async () => {
  render(<App initial="CookTogether" />);
  await waitFor(() => expect(screen.getByText("בחירת מתכונים")).toBeTruthy());
  fireEvent.press(screen.getByText("בחירת מתכונים"));
  await waitFor(() => expect(screen.getByLabelText("חיפוש מתכון")).toBeTruthy());
});

it("the week: 'יום בישול' opens the sheet on step 1 and 'המשך' goes to step 2", async () => {
  render(<App initial="Meal Plan" />);
  await waitFor(() => expect(screen.getByText("יום בישול")).toBeTruthy());
  expect(screen.getByText("בחר מתכונים לבישול")).toBeTruthy();
  fireEvent.press(screen.getByText("יום בישול"));
  await waitFor(() => expect(screen.getByText("מתי מבשלים?")).toBeTruthy());
  fireEvent.press(screen.getByText("המשך"));
  await waitFor(() => expect(screen.getByText("מה מבשלים?")).toBeTruthy());
});
