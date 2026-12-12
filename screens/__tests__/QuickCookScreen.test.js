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

it("lists each recipe once, suggestions first then the rest, and filters when searching", async () => {
  const many = Array.from({ length: 9 }, (_, i) => row(i + 1, `מתכון ${i + 1}`, 4));
  many.push(row(10, "קציצות", 6));
  require("../../util/database").fetchAllRecipesWithCategories.mockResolvedValueOnce(many);
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("מתכון 1")).toBeTruthy());
  expect(screen.getByText(/^מוצע ל/)).toBeTruthy();
  expect(screen.getByText("כל המתכונים")).toBeTruthy();
  for (const r of many) expect(screen.getAllByText(r.title)).toHaveLength(1);
  fireEvent.changeText(screen.getByLabelText("חיפוש מתכון"), "קצי");
  expect(screen.queryByText("מתכון 1")).toBeNull();
  expect(screen.getByText("קציצות")).toBeTruthy();
  expect(screen.queryByText("כל המתכונים")).toBeNull();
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
