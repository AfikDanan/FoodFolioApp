// The combined prep list in the cooking flow, through REAL navigation (NavigationContainer + stack).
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
  reminderTime: () => null,
}));
jest.mock("../../util/telemetry", () => ({ track: jest.fn() }));
const mockPrefs = { value: null };
jest.mock("../../util/prefs", () => ({
  usePrefs: () => mockPrefs.value,
  getPrefs: () => mockPrefs.value,
}));

const mockMeta = new Map();
const ing = (name, quantity, unit, department = "פירות וירקות") => ({ name, quantity, unit, department });
const mockRow = (id, title, ingredients, steps) => ({
  id, title, servings: 4, totalTime: "60 דקות", categoryNames: "עיקריות", tags: "[]", est_idx: "[]",
  ingredients: JSON.stringify(ingredients),
  instructions: JSON.stringify(Object.fromEntries(steps.map((s, i) => [i + 1, s]))),
});
const mockRows = [
  mockRow(1, "עוף", [ing("שום", 6, "שן"), ing("תפוחי אדמה", 6, "יחידה")], [
    "מחממים תנור ל־200 מעלות.",
    "מקלפים ופורסים את השום דק.",
    "חותכים תפוחי אדמה לרבעים ומסדרים בתבנית עם השום.",
    "אופים בתנור 60 דקות.",
  ]),
  mockRow(2, "שקשוקה", [ing("שום", 2, "שן"), ing("ביצים", 4, "יחידה")], [
    "קוצצים את השום, מחממים שמן במחבת ומטגנים 3 דקות.",
    "שוברים את הביצים ומבשלים 6 דקות.",
  ]),
  mockRow(3, "פשטידה", [], ["קוצצים את הבצל.", "מטגנים במחבת."]),
];
jest.mock("../../util/database", () => ({
  fetchAllRecipesWithCategories: jest.fn(async () => mockRows),
  getMeta: jest.fn(async (k) => (mockMeta.has(k) ? mockMeta.get(k) : null)),
  setMeta: jest.fn(async (k, v) => void mockMeta.set(k, v)),
}));

import "react-native-gesture-handler/jestSetup";
import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createStackNavigator } from "@react-navigation/stack";
import CookTogetherScreen from "../CookTogetherScreen";
const { normalizePrefs } = jest.requireActual("../../util/prefs");
import { loadCookRun } from "../../util/planStore";
import { track } from "../../util/telemetry";

const Stack = createStackNavigator();
const App = ({ params }) => (
  <NavigationContainer>
    <Stack.Navigator initialRouteName="CookTogether" screenOptions={{ headerShown: false, animation: "none" }}>
      <Stack.Screen name="CookTogether" component={CookTogetherScreen} initialParams={params} />
    </Stack.Navigator>
  </NavigationContainer>
);
const TWO = { dishes: [{ id: 1, servings: 4 }, { id: 2, servings: 4 }] };

beforeEach(() => {
  mockMeta.clear();
  jest.clearAllMocks();
  mockPrefs.value = normalizePrefs(null);
  jest.useFakeTimers({
    now: new Date(2026, 11, 12, 12, 0, 0),
    doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "performance", "hrtime", "requestIdleCallback", "cancelIdleCallback"],
  });
});
afterEach(() => jest.useRealTimers());

const openPlan = async (params = TWO) => {
  const view = render(<App params={params} />);
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  return view;
};
const toPrep = async () => {
  fireEvent.press(screen.getByText("מתחילים לבשל"));
  await waitFor(() => expect(screen.getByText("מוכן, מתחילים לבשל")).toBeTruthy());
};

it("with the setting on, the plan shows the prep row and counts its minutes in", async () => {
  await openPlan();
  expect(screen.getByText("הכנה מקדימה")).toBeTruthy();
  expect(screen.getByText("2 משימות · כ־5 דק׳ · חותכים פעם אחת לכל המנות")).toBeTruthy();
  expect(screen.getByText(/^כולל 5 דק׳ הכנה מקדימה/)).toBeTruthy();
});

it("the plan total is simulated on the tracks the run will use, plus the prep minutes", async () => {
  const { buildTracks, kitchenTotal } = require("../../util/cookSession");
  const { normalizeRecipe } = require("../../util/recipeUtils");
  const { timeLabel } = require("../../util/recipeUtils");
  const base = buildTracks(mockRows.slice(0, 2).map((r) => ({ r: normalizeRecipe(r), factor: 1 })));
  const { buildPrepList, sessionMinutes } = require("../../util/prepList");
  const prepMin = buildPrepList(base).minutes;
  const expected = sessionMinutes(base, mockPrefs.value.kitchen, true);
  expect(expected).toBeLessThan(kitchenTotal(base, mockPrefs.value.kitchen) + prepMin);
  await openPlan();
  expect(screen.getByText(`סך הכל ${timeLabel(expected)}`)).toBeTruthy();
});

it("the plan has no prep row for dishes with nothing to prepare", async () => {
  await openPlan({ dishes: [{ id: 3, servings: 4 }] });
  expect(screen.queryByText("הכנה מקדימה")).toBeNull();
  fireEvent.press(screen.getByText("מתחילים לבשל"));
  await waitFor(() => expect(screen.getByText("סיימתי, הלאה")).toBeTruthy());
});

it("start -> prep -> tick a row -> ready: the run drops the pure prep step and tags the mixed one", async () => {
  await openPlan();
  await toPrep();
  expect(screen.getByText("0 מתוך 2 · כ־5 דק׳ נשארו")).toBeTruthy();
  expect(screen.getByText("חותכים וקולפים")).toBeTruthy();
  // one row per ingredient, with what each dish needs of it
  expect(screen.getByText("6 פרוסות דק לעוף")).toBeTruthy();
  expect(screen.getByText("2 קצוצות לשקשוקה")).toBeTruthy();
  expect(screen.getByText("6 חתוכים לרבעים לעוף")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("שום"));
  expect(screen.getByText("1 מתוך 2 · כ־5 דק׳ נשארו")).toBeTruthy();
  expect(screen.getByLabelText("שום").props.accessibilityState).toEqual({ checked: true });

  fireEvent.press(screen.getByText("מוכן, מתחילים לבשל"));
  await waitFor(() => expect(screen.getByText("סיימתי, הלאה")).toBeTruthy());
  expect(screen.queryByText(/מקלפים ופורסים את השום/)).toBeNull();
  expect(screen.getAllByText("תפוחי אדמה כבר מוכנים מההכנה").length).toBeGreaterThan(0);
  expect(screen.getByText(/שלב חיתוך אחד כבר בוצע בהכנה/)).toBeTruthy();
  expect(track).toHaveBeenCalledWith("cook_prep_started", { item_count: 2 });
  expect(track).toHaveBeenCalledWith("cook_prep_finished", { item_count: 2, skipped: false });
});

it("skipping the prep starts with every step and no tags", async () => {
  await openPlan();
  await toPrep();
  fireEvent.press(screen.getByText("לדלג"));
  await waitFor(() => expect(screen.getByText("סיימתי, הלאה")).toBeTruthy());
  expect(screen.getAllByText(/מקלפים ופורסים את השום/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/כבר מוכנ.* מההכנה/)).toBeNull();
  expect(track).toHaveBeenCalledWith("cook_prep_finished", { item_count: 2, skipped: true });
});

it("the close button on the prep goes back to the plan", async () => {
  await openPlan();
  await toPrep();
  fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  expect(screen.getByText("הכנה מקדימה")).toBeTruthy();
});

it("the plan row opens the prep too", async () => {
  await openPlan();
  fireEvent.press(screen.getByLabelText("הכנה מקדימה"));
  await waitFor(() => expect(screen.getByText("מוכן, מתחילים לבשל")).toBeTruthy());
});

it("with the setting off there is no row and the start goes straight to the run", async () => {
  mockPrefs.value = normalizePrefs({ prepFirst: false });
  await openPlan();
  expect(screen.queryByText("הכנה מקדימה")).toBeNull();
  expect(screen.queryByText(/הכנה מקדימה/)).toBeNull();
  fireEvent.press(screen.getByText("מתחילים לבשל"));
  await waitFor(() => expect(screen.getByText("סיימתי, הלאה")).toBeTruthy());
  expect(screen.queryByText("מוכן, מתחילים לבשל")).toBeNull();
  expect(screen.getAllByText(/מקלפים ופורסים את השום/).length).toBeGreaterThan(0);
  expect(track).not.toHaveBeenCalledWith("cook_prep_started", expect.anything());
});

it("closing the app in the middle of the prep keeps the ticks", async () => {
  const first = await openPlan();
  await toPrep();
  fireEvent.press(screen.getByLabelText("תפוחי אדמה"));
  await waitFor(async () => expect((await loadCookRun()).prep).toEqual({ phase: "prep", done: false, checked: expect.any(Array) }));
  first.unmount();

  render(<App params={TWO} />);
  await waitFor(() => expect(screen.getByText("מוכן, מתחילים לבשל")).toBeTruthy());
  expect(screen.getByText("1 מתוך 2 · כ־5 דק׳ נשארו")).toBeTruthy();
  expect(screen.getByLabelText("תפוחי אדמה").props.accessibilityState).toEqual({ checked: true });
  expect(screen.getByLabelText("שום").props.accessibilityState).toEqual({ checked: false });
});

it("resuming a run that began after the prep rebuilds the same tracks", async () => {
  const first = await openPlan();
  await toPrep();
  fireEvent.press(screen.getByText("מוכן, מתחילים לבשל"));
  await waitFor(() => expect(screen.getByText("סיימתי, הלאה")).toBeTruthy());
  await waitFor(async () => expect((await loadCookRun())?.prep?.done).toBe(true));
  first.unmount();

  render(<App params={TWO} />);
  await waitFor(() => expect(screen.getByText("סיימתי, הלאה")).toBeTruthy());
  expect(screen.queryByText(/מקלפים ופורסים את השום/)).toBeNull();
  expect(screen.getAllByText("תפוחי אדמה כבר מוכנים מההכנה").length).toBeGreaterThan(0);
});
