import React from "react";
import { render, waitFor, fireEvent, act } from "@testing-library/react-native";
import CookTogetherScreen from "../CookTogetherScreen";
import { loadCookRun } from "../../util/planStore";
import { normalizeRecipe } from "../../util/recipeUtils";
import { buildTracks, simulate } from "../../util/cookSession";
import { planStart, finishDate } from "../../util/kitchen";
import { itemsSignature } from "../../util/cookItems";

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

const open = (params) =>
  render(<CookTogetherScreen navigation={{ navigate: jest.fn(), goBack: jest.fn() }} route={{ params }} />);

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
  const recipes = mockRows.map(normalizeRecipe);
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

it("an empty list disables the start button", async () => {
  const screen = open(dishes2);
  await waitFor(() => expect(screen.getAllByLabelText("הסרה")).toHaveLength(2));
  fireEvent.press(screen.getAllByLabelText("הסרה")[0]);
  fireEvent.press(screen.getAllByLabelText("הסרה")[0]);
  expect(screen.getAllByText("בחרו לפחות מתכון אחד")).toHaveLength(2); // the list and the button
  expect(screen.queryByText("מתחילים לבשל")).toBeNull();
  expect(screen.getByRole("button", { name: /בחרו לפחות מתכון אחד/ }).props.accessibilityState?.disabled).toBe(true);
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
