import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import QuickCookScreen from "../QuickCookScreen";

const steps = JSON.stringify({ 1: "קוצצים את הבצל.", 2: "מטגנים במחבת." });
const row = (id, title, servings, instructions = steps) => ({
  id,
  title,
  servings,
  totalTime: "60 דקות",
  categoryNames: "עיקריות",
  ingredients: "[]",
  instructions,
  tags: "[]",
  est_idx: "[]",
});
const mockRows = [row(1, "פשטידה", 4), row(2, "קציצות", 6), row(3, "סלט", 2, "{}")];

jest.mock("../../util/database", () => ({
  fetchAllRecipesWithCategories: jest.fn(async () => mockRows),
}));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  const prefs = normalizePrefs(null);
  return { usePrefs: () => prefs };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const open = () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn() };
  const screen = render(<QuickCookScreen navigation={navigation} />);
  return { screen, navigation };
};

jest.mock("../../util/planStore", () => ({ savePlannedCook: jest.fn(async () => {}) }));
jest.mock("../../util/reminders", () => ({ syncPlannedReminder: jest.fn(async () => null) }));

it("shows how many recipes are picked", async () => {
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  expect(screen.getByText("בחרו מתכון אחד או יותר")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("פשטידה"));
  fireEvent.press(screen.getByLabelText("קציצות"));
  expect(screen.getByText(/^2 מתכונים · כ־/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText("קציצות"));
  expect(screen.getByText(/^1 מתכון · כ־/)).toBeTruthy();
});

describe("the shared recipes page in pick mode", () => {
  const db = require("../../util/database");
  const cooking = (id, title, categoryNames, extra = {}) => ({ ...row(id, title, 4), categoryNames, ...extra });
  const morningRows = [
    cooking(1, "קרפ", "ארוחות בוקר"),
    cooking(2, "פנקייק", "ארוחות בוקר"),
    cooking(3, "שקשוקה", "ארוחות בוקר"),
    cooking(4, "עוף בתנור", "עיקריות"),
    cooking(5, "מרק כתומים", "מרקים", { tags: JSON.stringify(["צמחוני"]) }),
  ];
  const atHour = (h) =>
    jest.useFakeTimers({
      now: new Date(2026, 11, 12, h, 0, 0),
      doNotFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
    });
  afterEach(() => jest.useRealTimers());

  it("opens on the suggestion chip, filters to it, and shows everything on הכל", async () => {
    atHour(8);
    db.fetchAllRecipesWithCategories.mockResolvedValueOnce(morningRows);
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("קרפ")).toBeTruthy());
    expect(screen.getByLabelText("✦ מוצע לבוקר").props.accessibilityState.selected).toBe(true);
    expect(screen.getByText("פנקייק")).toBeTruthy();
    expect(screen.getByText("שקשוקה")).toBeTruthy();
    expect(screen.queryByText("עוף בתנור")).toBeNull(); // never at breakfast
    expect(screen.queryByText("מרק כתומים")).toBeNull();

    fireEvent.press(screen.getByLabelText("הכל · 5"));
    expect(screen.getByLabelText("✦ מוצע לבוקר").props.accessibilityState.selected).toBe(false);
    for (const t of ["קרפ", "פנקייק", "שקשוקה", "עוף בתנור", "מרק כתומים"]) expect(screen.getByText(t)).toBeTruthy();

    fireEvent.press(screen.getByLabelText("✦ מוצע לבוקר"));
    expect(screen.queryByText("עוף בתנור")).toBeNull();
  });

  it("opens on הכל, without a suggestion chip, when nothing suits the meal", async () => {
    atHour(8);
    db.fetchAllRecipesWithCategories.mockResolvedValueOnce(morningRows.slice(3));
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("עוף בתנור")).toBeTruthy());
    expect(screen.queryByLabelText(/מוצע ל/)).toBeNull();
    expect(screen.getByText("מרק כתומים")).toBeTruthy();
  });

  it("every card has a checkbox, tapping a card toggles it, and search, category and tag chips filter", async () => {
    atHour(13);
    db.fetchAllRecipesWithCategories.mockResolvedValueOnce(morningRows);
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("עוף בתנור")).toBeTruthy());
    expect(screen.getByLabelText("✦ מוצע לצהריים").props.accessibilityState.selected).toBe(true);
    expect(screen.queryByText("קרפ")).toBeNull();
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(0);
    fireEvent.press(screen.getByLabelText("עוף בתנור"));
    expect(screen.getByLabelText("עוף בתנור").props.accessibilityState.selected).toBe(true);
    expect(screen.getAllByRole("checkbox").some((c) => c.props.accessibilityState.checked)).toBe(true);
    fireEvent.press(screen.getByLabelText("עוף בתנור"));
    expect(screen.getByText("בחרו מתכון אחד או יותר")).toBeTruthy();

    fireEvent.press(screen.getByLabelText("הכל · 5"));
    fireEvent.changeText(screen.getByLabelText("חיפוש מתכון"), "קצי");
    expect(screen.getByText("לא נמצאו מתכונים")).toBeTruthy();
    fireEvent.press(screen.getByText("ניקוי סינון"));
    expect(screen.getByText("קרפ")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("מרקים · 1"));
    expect(screen.queryByText("קרפ")).toBeNull();
    expect(screen.getByText("מרק כתומים")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("מרקים · 1")); // off again
    fireEvent.press(screen.getByLabelText("צמחוני"));
    expect(screen.getByText("מרק כתומים")).toBeTruthy();
    expect(screen.queryByText("קרפ")).toBeNull();
  });
});

it("offers cooking now or choosing a day only once something is picked", async () => {
  const { screen, navigation } = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  expect(screen.queryByText("מבשלים עכשיו")).toBeNull();
  expect(screen.queryByText("בוחרים יום")).toBeNull();
  fireEvent.press(screen.getByLabelText("פשטידה"));
  fireEvent.press(screen.getByLabelText("קציצות"));
  expect(screen.getByText("בוחרים יום")).toBeTruthy();
  fireEvent.press(screen.getByText("מבשלים עכשיו"));
  expect(navigation.navigate).toHaveBeenCalledWith("CookTogether", {
    dishes: [{ id: 1, servings: 4 }, { id: 2, servings: 6 }],
  });
});

it("does not let a recipe without steps be picked", async () => {
  const { screen, navigation } = open();
  await waitFor(() => expect(screen.getByText("סלט")).toBeTruthy());
  expect(screen.getByText(/אין שלבים/)).toBeTruthy();
  fireEvent.press(screen.getByLabelText("סלט"));
  expect(screen.getByText("בחרו מתכון אחד או יותר")).toBeTruthy();
});

describe("empty and loading states", () => {
  const db = require("../../util/database");

  it("shows a spinner while recipes load", async () => {
    let release;
    db.fetchAllRecipesWithCategories.mockImplementationOnce(() => new Promise((res) => (release = res)));
    const { screen } = open();
    expect(screen.getByLabelText("טוען מתכונים")).toBeTruthy();
    expect(screen.queryByText("עדיין אין מתכונים")).toBeNull();
    release([]);
    await waitFor(() => expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy());
    expect(screen.queryByLabelText("טוען מתכונים")).toBeNull();
  });

  it("offers adding a recipe when there are none", async () => {
    db.fetchAllRecipesWithCategories.mockResolvedValueOnce([]);
    const { screen, navigation } = open();
    await waitFor(() => expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy());
    fireEvent.press(screen.getByText("הוספת מתכון"));
    expect(navigation.navigate).toHaveBeenCalledWith("AddRecipe", { start: "link", at: expect.any(Number) });
  });
});

describe("load failure", () => {
  const { fetchAllRecipesWithCategories } = require("../../util/database");
  it("shows an error with retry, not the empty state, and recovers", async () => {
    fetchAllRecipesWithCategories.mockRejectedValueOnce(new Error("db"));
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("לא הצלחנו לטעון את המתכונים")).toBeTruthy());
    expect(screen.queryByText("עדיין אין מתכונים")).toBeNull();
    fireEvent.press(screen.getByText("נסו שוב"));
    await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  });

  it("shows the empty state after a successful empty fetch", async () => {
    fetchAllRecipesWithCategories.mockResolvedValueOnce([]);
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy());
    expect(screen.queryByText("לא הצלחנו לטעון את המתכונים")).toBeNull();
  });
});
