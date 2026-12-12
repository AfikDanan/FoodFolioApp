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

it("shows how many recipes are picked", async () => {
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  expect(screen.getByText("בחרו לפחות מתכון אחד")).toBeTruthy();
  const add = screen.getAllByText("+ בחירה");
  fireEvent.press(add[0]);
  fireEvent.press(screen.getAllByText("+ בחירה")[0]);
  expect(screen.getByText(/^2 מתכונים · כ־/)).toBeTruthy();
});

it("changes the servings with the stepper and removes below 1", async () => {
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getAllByText("+ בחירה")[0]);
  expect(screen.getByText("4 מנות")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("הוספת פשטידה"));
  expect(screen.getByText("5 מנות")).toBeTruthy();
  for (let i = 0; i < 5; i++) fireEvent.press(screen.getByLabelText("הפחתת פשטידה"));
  expect(screen.queryByText(/מנות$/)).toBeNull();
  expect(screen.getByText("בחרו לפחות מתכון אחד")).toBeTruthy();
});

it("starts the plan with the picked dishes", async () => {
  const { screen, navigation } = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getAllByText("+ בחירה")[0]);
  fireEvent.press(screen.getAllByText("+ בחירה")[0]);
  fireEvent.press(screen.getByText("לתוכנית"));
  expect(navigation.navigate).toHaveBeenCalledWith("CookTogether", {
    dishes: [{ id: 1, servings: 4 }, { id: 2, servings: 6 }],
  });
});

it("does not let a recipe without steps be picked", async () => {
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("סלט")).toBeTruthy());
  expect(screen.getByText("אין שלבים")).toBeTruthy();
  expect(screen.getAllByText("+ בחירה")).toHaveLength(2);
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
