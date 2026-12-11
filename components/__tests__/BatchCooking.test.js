jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: ({ children }) => children }));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  return { usePrefs: () => normalizePrefs(null), getPrefs: () => normalizePrefs(null) };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("../../util/database", () => ({ getMeta: jest.fn(), setMeta: jest.fn() }));

import React from "react";
import { render, fireEvent, screen } from "@testing-library/react-native";
import BatchCooking from "../BatchCooking";
import { buildTracks, kitchenTotal } from "../../util/cookSession";
import { DEFAULT_KITCHEN } from "../../util/kitchen";
import { dateKey, timeLabel } from "../../util/recipeUtils";

const recipe = (id, title, time, steps) => ({
  id,
  title,
  cat: ["עיקריות"],
  tags: [],
  time,
  servings: 4,
  fridge: 3,
  steps,
  row: { ingredients: "[]" },
});
const recipes = [
  recipe(1, "עוף בתנור", 75, ["מחממים תנור ל־200 מעלות.", "צולים בתנור כשעה.", "מגישים."]),
  recipe(2, "מרק עדשים", 50, ["קוצצים בצל.", "מבשלים על אש נמוכה 35 דקות.", "טוחנים."]),
  recipe(3, "סלט ירקות", 10, ["חותכים ירקות.", "מערבבים."]),
];
const todayKey = dateKey(new Date());
const session = (extra = {}) => ({
  date: todayKey,
  days: 3,
  meals: ["ערב"],
  people: 2,
  picks: { 1: 2, 2: 1 },
  slots: [],
  shopping: false,
  finishBy: null,
  ...extra,
});

const open = (sess, onSave = jest.fn()) => {
  render(
    <BatchCooking recipes={recipes} meals={["ערב"]} session={sess} onSave={onSave} onShopping={jest.fn()} onCookNow={jest.fn()} toast={jest.fn()} />
  );
  fireEvent.press(screen.getByText("3. התוכנית"));
  return onSave;
};

afterEach(() => jest.useRealTimers());

it("swapping a dish replaces it and keeps its meal count", () => {
  const onSave = open(session());
  expect(screen.getByText("2 ארוחות")).toBeTruthy();
  fireEvent.press(screen.getAllByText("החלפה")[0]); // first dish: the chicken
  fireEvent.press(screen.getByText("סלט ירקות"));
  fireEvent.press(screen.getByText("שמירה להיום"));
  const picks = onSave.mock.calls[0][0].session.picks;
  expect(picks).toEqual({ 3: 2, 2: 1 });
});

it("swapping to a dish already picked adds the meals to it", () => {
  const onSave = open(session());
  fireEvent.press(screen.getAllByText("החלפה")[0]);
  fireEvent.press(screen.getAllByText("מרק עדשים").slice(-1)[0]);
  fireEvent.press(screen.getByText("שמירה להיום"));
  expect(onSave.mock.calls[0][0].session.picks).toEqual({ 2: 3 });
});

it("the kitchen stat is the kitchen total with no packing added, packing said apart", () => {
  open(session());
  const tracks = buildTracks([
    { r: recipes[0], factor: (2 * 2) / 4 },
    { r: recipes[1], factor: (1 * 2) / 4 },
  ]);
  const total = kitchenTotal(tracks, DEFAULT_KITCHEN);
  expect(screen.getByText(timeLabel(total))).toBeTruthy();
  expect(screen.getByText(/ועוד כ־20 דק׳ לחלוקה לקופסאות/)).toBeTruthy();
});

it("shows when to start when a finish time is set", () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 11, 6, 0), doNotFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "setImmediate", "clearImmediate", "nextTick", "queueMicrotask"] });
  open(session({ date: dateKey(new Date(2026, 11, 11)), finishBy: "23:00" }));
  expect(screen.getByText(/מתחילים ב־\d\d:\d\d כדי לסיים עד 23:00/)).toBeTruthy();
});

it("shows no start line without a finish time", () => {
  open(session());
  expect(screen.queryByText(/כדי לסיים עד/)).toBeNull();
});

describe("removing every dish on the plan step", () => {
  const emptied = (extra) => {
    const onSave = jest.fn();
    const onCookNow = jest.fn();
    render(
      <BatchCooking recipes={recipes} meals={["ערב"]} session={session(extra)} onSave={onSave} onShopping={jest.fn()} onCookNow={onCookNow} toast={jest.fn()} />
    );
    fireEvent.press(screen.getByText("3. התוכנית"));
    fireEvent.press(screen.getByLabelText("הסרת עוף בתנור"));
    fireEvent.press(screen.getByLabelText("הסרת מרק עדשים"));
    return { onSave, onCookNow };
  };

  it("disables both buttons, asks for a recipe and hides the start line", () => {
    const { onSave, onCookNow } = emptied({ date: dateKey(new Date(2026, 11, 11)), finishBy: "23:00" });
    expect(screen.getByText("בחרו לפחות מתכון אחד")).toBeTruthy();
    expect(screen.queryByText(/כדי לסיים עד/)).toBeNull();
    expect(screen.queryByText("שמירה להיום")).toBeNull();
    fireEvent.press(screen.getByText("בחרו לפחות מתכון אחד"));
    fireEvent.press(screen.getByText("לבשל כבר עכשיו"));
    expect(onSave).not.toHaveBeenCalled();
    expect(onCookNow).not.toHaveBeenCalled();
  });
});

it("cooking now saves without a reminder", () => {
  const onSave = open(session());
  fireEvent.press(screen.getByText("לבשל כבר עכשיו"));
  expect(onSave.mock.calls[0][1]).toEqual({ cookingNow: true });
});
