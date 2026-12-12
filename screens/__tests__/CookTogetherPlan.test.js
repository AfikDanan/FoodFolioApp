import React from "react";
import { render, waitFor, fireEvent, act } from "@testing-library/react-native";
import CookTogetherScreen from "../CookTogetherScreen";
import { loadCookRun } from "../../util/planStore";
import { normalizeRecipe } from "../../util/recipeUtils";
import { buildTracks, simulate } from "../../util/cookSession";
import { planStart, finishDate } from "../../util/kitchen";
import { itemsSignature } from "../../util/cookItems";
import { cancelCookReminder } from "../../util/reminders";

const mockSteps = {
  1: "קוצצים את הבצל והירקות.",
  2: "מטגנים במחבת עד להזהבה.",
  3: "אופים בתנור 180 מעלות 40 דקות.",
};
const mockRow = (id, title) => ({
  id,
  title,
  servings: 4,
  totalTime: "60 דקות",
  categoryNames: "עיקריות",
  ingredients: "[]",
  instructions: JSON.stringify(mockSteps),
  tags: "[]",
  est_idx: "[]",
});
const mockRows = [mockRow(1, "פשטידה"), mockRow(2, "קציצות"), mockRow(3, "מרק עדשים")];
// Two oven dishes at very different heat: the cake cannot join the chicken.
mockRows.push({ ...mockRow(4, "עוף"), instructions: JSON.stringify({ 1: "אופים בתנור 200 מעלות 60 דקות." }) });
mockRows.push({ ...mockRow(5, "עוגה"), instructions: JSON.stringify({ 1: "מערבבים את הבלילה.", 2: "אופים בתנור 140 מעלות 40 דקות." }) });

jest.mock("../../util/database", () => ({
  fetchAllRecipesWithCategories: jest.fn(async () => mockRows),
}));
jest.mock("../../util/planStore", () => ({
  loadCookRun: jest.fn(async () => null),
  saveCookRun: jest.fn(async () => {}),
}));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  const prefs = normalizePrefs(null);
  return { usePrefs: () => prefs };
});
jest.mock("../../util/reminders", () => ({
  cancelCookReminder: jest.fn(async () => {}),
  scheduleCookReminder: jest.fn(async () => "id"),
  // same rule as the real one (the real module needs the native notifications package)
  reminderTime: ({ startAt, lead, now }) => {
    const at = new Date(startAt.getTime() - (Number(lead) || 0) * 60000);
    return at.getTime() > now.getTime() ? at : null;
  },
}));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return { useFocusEffect: (cb) => useEffect(cb, [cb]) };
});
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const NOW = new Date(2026, 11, 11, 12, 0, 0);
const hhmm = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

beforeEach(() => {
  // Only the clock is faked; timers stay real so waitFor works.
  jest.useFakeTimers({
    now: NOW,
    doNotFake: [
      "setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate",
      "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "performance",
      "hrtime", "requestIdleCallback", "cancelIdleCallback",
    ],
  });
  loadCookRun.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

const nav = { navigate: jest.fn(), goBack: jest.fn(), replace: jest.fn() };
const open = (params) => render(<CookTogetherScreen navigation={nav} route={{ params }} />);

const dishes2 = { dishes: [{ id: 1, servings: 4 }, { id: 2, servings: 4 }] };

it("shows the start and finish in the header", async () => {
  const screen = open(dishes2);
  await waitFor(() => expect(screen.getAllByText(/^מוכן ב־\d\d:\d\d$/).length).toBeGreaterThan(0));
  expect(screen.getByText(/^מתחילים \d\d:\d\d · 2 מתכונים$/)).toBeTruthy();
  expect(screen.getByText("מתחילים לבשל")).toBeTruthy();
});

it("removing one of two dishes leaves one row and updates the header", async () => {
  const screen = open(dishes2);
  await waitFor(() => expect(screen.getAllByLabelText("הסרה")).toHaveLength(2));
  fireEvent.press(screen.getAllByLabelText("הסרה")[0]);
  expect(screen.getAllByLabelText("הסרה")).toHaveLength(1);
  expect(screen.getByText(/ · מתכון אחד$/)).toBeTruthy();
});

it("with finish 18:00 the start line comes from planStart", async () => {
  const params = {
    dishes: [{ id: 1, servings: 4 }, { id: 2, servings: 4 }, { id: 3, servings: 4 }],
    finishBy: "18:00",
    date: "2026-12-11",
    fromCookDay: true,
  };
  const recipes = mockRows.slice(0, 3).map(normalizeRecipe);
  const tracks = buildTracks(recipes.map((r) => ({ r, factor: 1 })));
  const total = simulate(tracks).total;
  const want = planStart({ totalMin: total, finishAt: finishDate(NOW, "18:00"), now: NOW });
  const screen = open(params);
  await waitFor(() =>
    expect(
      screen.getByText(`מתחילים ב־${hhmm(want.startAt)} · מוכן ב־18:00 (כולל ${want.bufferMin} דק׳ מרווח)`)
    ).toBeTruthy()
  );
  expect(screen.getByText("עריכת יום הבישול")).toBeTruthy();
});

it("an empty list offers picking recipes instead of starting", async () => {
  const screen = open(dishes2);
  await waitFor(() => expect(screen.getAllByLabelText("הסרה")).toHaveLength(2));
  fireEvent.press(screen.getAllByLabelText("הסרה")[0]);
  fireEvent.press(screen.getAllByLabelText("הסרה")[0]);
  expect(screen.getByText("בחרו לפחות מתכון אחד")).toBeTruthy(); // the list
  expect(screen.queryByText("מתחילים לבשל")).toBeNull();
  const pick = screen.getByRole("button", { name: "בחירת מתכונים" });
  expect(pick.props.accessibilityState?.disabled).toBe(false);
  fireEvent.press(pick);
  expect(nav.replace).toHaveBeenCalledWith("QuickCook");
});

it("a saved run for other dishes opens the plan, not the run", async () => {
  loadCookRun.mockResolvedValue({
    signature: itemsSignature([{ id: 3, servings: 4 }]),
    run: [{ i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 }],
    at: NOW.getTime(),
  });
  const screen = open({ dishes: [{ id: 1, servings: 4 }] });
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  expect(screen.getByText("המנות")).toBeTruthy();
});

it("a saved run for the same dishes resumes", async () => {
  loadCookRun.mockResolvedValue({
    signature: itemsSignature([{ id: 1, servings: 4 }]),
    run: [{ i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 }],
    at: NOW.getTime(),
  });
  const screen = open({ dishes: [{ id: 1, servings: 4 }] });
  await waitFor(() => expect(screen.queryByText("המנות")).toBeNull());
  expect(screen.queryByText("מתחילים לבשל")).toBeNull();
});

const waiting = (endsAt) => ({ i: 0, phase: "waiting", endsAt, left: null, fromTimer: false, since: 0 });
const ready2 = { i: 1, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 };

it("resumes a run whose dishes were edited, matched by the original params", async () => {
  const params = { dishes: [{ id: 1, servings: 4 }] };
  const edited = [{ id: 1, servings: 4 }, { id: 2, servings: 4 }];
  loadCookRun.mockResolvedValue({
    origin: itemsSignature([{ id: 1, servings: 4 }]),
    items: edited,
    signature: itemsSignature(edited),
    run: [
      { i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 },
      { i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 },
    ],
    at: NOW.getTime(),
  });
  const screen = open(params);
  await waitFor(() => expect(screen.getByText("מודרך")).toBeTruthy()); // the run header
  expect(screen.queryByText("המנות")).toBeNull();
  expect(screen.queryByText("מתחילים לבשל")).toBeNull();
});

it("the board does not offer the done button for a step the oven blocks", async () => {
  const items = [{ id: 4, servings: 4 }, { id: 5, servings: 4 }];
  loadCookRun.mockResolvedValue({
    origin: itemsSignature(items),
    items,
    signature: itemsSignature(items),
    run: [waiting(NOW.getTime() + 30 * 60000), ready2],
    at: NOW.getTime(),
  });
  const screen = open({ dishes: items });
  await waitFor(() => expect(screen.getByText("לוח")).toBeTruthy());
  fireEvent.press(screen.getByText("לוח"));
  expect(screen.getByText("מחכים לתנור עד 12:30")).toBeTruthy();
  expect(screen.queryByText("סיימתי, מפעילים טיימר")).toBeNull();
});

it("a quick cook cancels the quick reminder on start, a cooking day the day one", async () => {
  cancelCookReminder.mockClear();
  let screen = open(dishes2);
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  fireEvent.press(screen.getByText("מתחילים לבשל"));
  expect(cancelCookReminder).toHaveBeenCalledWith("quick");
  screen.unmount();
  cancelCookReminder.mockClear();
  screen = open({ ...dishes2, fromCookDay: true });
  await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
  fireEvent.press(screen.getByText("מתחילים לבשל"));
  expect(cancelCookReminder).toHaveBeenCalledWith("day");
});

describe("the quick-cook reminder button", () => {
  const recipes = mockRows.map(normalizeRecipe);
  const total = simulate(buildTracks(recipes.slice(0, 1).map((r) => ({ r, factor: 1 })))).total;
  // The finish time whose start is `mins` minutes after NOW.
  const finishFor = (mins) => {
    for (let m = 0; m < 24 * 60; m++) {
      const t = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
      const r = planStart({ totalMin: total, finishAt: finishDate(NOW, t), now: NOW });
      const away = Math.round((r.startAt.getTime() - NOW.getTime()) / 60000);
      if (!r.late && away === mins) return t;
    }
    throw new Error("no finish time");
  };
  const dish = [{ id: 1, servings: 4 }];

  it("is hidden when the reminder time (start minus the lead) has passed", async () => {
    const screen = open({ dishes: dish, finishBy: finishFor(5) }); // lead is 15
    await waitFor(() => expect(screen.getByText("המנות")).toBeTruthy());
    expect(screen.queryByText(/תזכירו לי ב־/)).toBeNull();
  });
  it("is shown when the reminder time is ahead", async () => {
    const screen = open({ dishes: dish, finishBy: finishFor(60) });
    await waitFor(() => expect(screen.getByText(/תזכירו לי ב־/)).toBeTruthy());
  });
});

const { fetchAllRecipesWithCategories } = require("../../util/database");

it("editing the cooking day pops back to the Meal Plan tab inside Home", async () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn() };
  const params = { dishes: [{ id: 1, servings: 4 }], finishBy: "18:00", date: "2026-12-11", fromCookDay: true };
  const screen = render(<CookTogetherScreen navigation={navigation} route={{ params }} />);
  await waitFor(() => expect(screen.getByText("עריכת יום הבישול")).toBeTruthy());
  fireEvent.press(screen.getByText("עריכת יום הבישול"));
  expect(navigation.popTo).toHaveBeenCalledWith("Home", { screen: "Meal Plan", params: { openCookDay: expect.any(Number) } });
  expect(navigation.navigate).not.toHaveBeenCalled();
});

it("shows an error with a way out when the recipes fail to load", async () => {
  fetchAllRecipesWithCategories.mockRejectedValueOnce(new Error("db"));
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  const screen = render(<CookTogetherScreen navigation={navigation} route={{ params: dishes2 }} />);
  await waitFor(() => expect(screen.getByText("לא הצלחנו לטעון את המתכונים")).toBeTruthy());
  fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
  expect(navigation.goBack).toHaveBeenCalled();
});
