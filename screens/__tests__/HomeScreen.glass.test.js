import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import HomeScreen from "../HomeScreen";
import { fetchAllRecipesWithCategories } from "../../util/database";
import { greeting, longDate } from "../../util/recipeUtils";
import { loadCookRun, loadPlannedCook } from "../../util/planStore";

const row = (id, title, extra = {}) => ({
  id,
  title,
  servings: 4,
  totalTime: "30 דקות",
  categoryNames: "עיקריות",
  ingredients: "[]",
  instructions: JSON.stringify({ 1: "מבשלים." }),
  tags: "[]",
  est_idx: "[]",
  ...extra,
});
let mockRows = [
  row(1, "פשטידה"),
  row(2, "קציצות"),
  row(3, "לברק", { source_url: "https://www.instagram.com/p/x" }),
  row(4, "מג׳דרה"),
];

jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => mockRows) }));
jest.mock("../../util/planStore", () => ({
  loadCookRun: jest.fn(async () => null),
  loadPlannedCook: jest.fn(async () => null),
  savePlannedCook: jest.fn(async () => {}),
}));
jest.mock("../../util/reminders", () => ({ cancelCookReminder: jest.fn(async () => {}) }));
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  return { useFocusEffect: (cb) => React.useEffect(cb, []), useIsFocused: () => true };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const open = () => {
  const navigation = { navigate: jest.fn() };
  return { navigation, screen: render(<HomeScreen navigation={navigation} />) };
};

beforeEach(() => {
  jest.useFakeTimers({ advanceTimers: true, now: new Date(2026, 11, 12, 19, 12) });
  loadCookRun.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

it("shows the evening heading, the 3 newest recipes and the quick-cook button", async () => {
  const { screen, navigation } = open();
  await waitFor(() => expect(screen.getByText("מתאים לארוחת ערב")).toBeTruthy());
  expect(screen.getByText("ערב טוב")).toBeTruthy();
  expect(screen.getByText("חיפוש ב־4 מתכונים")).toBeTruthy();
  expect(screen.getByText("נוספו לאחרונה")).toBeTruthy();
  // 4 recipes: ids 4, 3, 2 are the newest (also in the rail, so use the meta line to tell the list rows apart).
  expect(screen.getByText("30 דק׳ · אינסטגרם")).toBeTruthy();
  expect(screen.queryByTestId("home-resume")).toBeNull();
  fireEvent.press(screen.getByTestId("home-quick-cook"));
  expect(navigation.navigate).toHaveBeenCalledWith("QuickCook");
});

it("hides the suggestions row when nothing suits the meal", async () => {
  jest.setSystemTime(new Date(2026, 11, 12, 8, 0)); // breakfast: the rows are mains and a meat dish
  const saved = mockRows;
  mockRows = [row(1, "עוף בבצל וערמונים"), row(2, "סטייק פרגית על ירקות בתנור"), row(3, "פרגיות עם אטריות ואורז"), row(4, "מרק כתומים", { categoryNames: "מרקים" })];
  try {
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("חיפוש ב־4 מתכונים")).toBeTruthy());
    expect(screen.queryByText("מתאים לארוחת בוקר")).toBeNull();
    expect(screen.queryByText("לפי השעה ביום")).toBeNull();
  } finally {
    mockRows = saved;
  }
});

it("suggests crepes at breakfast", async () => {
  jest.setSystemTime(new Date(2026, 11, 12, 8, 0));
  const saved = mockRows;
  mockRows = [row(1, "קרפ", { categoryNames: "ארוחות בוקר" }), row(2, "עוף בתנור")];
  try {
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("מתאים לארוחת בוקר")).toBeTruthy());
    expect(screen.getAllByText("קרפ").length).toBeGreaterThan(0);
  } finally {
    mockRows = saved;
  }
});

it("search navigates, and the removed date line, all-recipes link, subtitle and caption are not on Home", async () => {
  const { screen, navigation } = open();
  await waitFor(() => expect(screen.getByText("חיפוש ב־4 מתכונים")).toBeTruthy());
  fireEvent.press(screen.getByText("חיפוש ב־4 מתכונים"));
  expect(navigation.navigate).toHaveBeenCalledWith("All Recipes", { focusSearch: expect.any(Number) });
  expect(screen.getByText(greeting())).toBeTruthy();
  expect(screen.queryByText(longDate(new Date()))).toBeNull();
  expect(screen.queryByText("כל המתכונים")).toBeNull();
  expect(screen.queryByText("לפי השעה ביום")).toBeNull();
  expect(screen.queryByText("מתכון אחד או כמה, עכשיו או ביום אחר")).toBeNull();
});

it("shows a resume hero for a fresh cook run and hides the quick-cook button", async () => {
  const items = [{ id: 1, servings: 4 }, { id: 2, servings: 4 }];
  loadCookRun.mockResolvedValue({
    origin: "o",
    items,
    signature: "s",
    run: [
      { i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 },
      { i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 },
    ],
    at: Date.now() - 60000,
  });
  const { screen, navigation } = open();
  await waitFor(() => expect(screen.getByTestId("home-resume")).toBeTruthy());
  expect(screen.getByText("מבשלים עכשיו · 2 מתכונים")).toBeTruthy();
  expect(screen.getByText(/^מוכן ב־\d\d:\d\d$/)).toBeTruthy();
  expect(screen.queryByTestId("home-quick-cook")).toBeNull();
  fireEvent.press(screen.getByTestId("home-resume"));
  expect(navigation.navigate).toHaveBeenCalledWith("CookTogether", { dishes: items, resume: true });
});

it("ignores a stale cook run", async () => {
  loadCookRun.mockResolvedValue({ items: [{ id: 1, servings: 4 }], run: [], at: Date.now() - 13 * 3600 * 1000 });
  const { screen } = open();
  await waitFor(() => expect(screen.getByTestId("home-quick-cook")).toBeTruthy());
  expect(screen.queryByTestId("home-resume")).toBeNull();
});

it("with no recipes offers adding one", async () => {
  mockRows = [];
  try {
    const { screen, navigation } = open();
    await waitFor(() => expect(screen.getByText("הוספת מתכון")).toBeTruthy());
    fireEvent.press(screen.getByText("הוספת מתכון"));
    expect(navigation.navigate).toHaveBeenCalledWith("AddRecipe", { start: "link", at: expect.any(Number) });
  } finally {
    mockRows = [row(1, "פשטידה")];
  }
});

it("shows an error with a retry when the recipes fail to load", async () => {
  fetchAllRecipesWithCategories.mockRejectedValueOnce(new Error("db"));
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("לא הצלחנו לטעון את המתכונים")).toBeTruthy());
  expect(screen.queryByText("עדיין אין מתכונים. מוסיפים את הראשון ומתחילים לבשל.")).toBeNull();
  fireEvent.press(screen.getByText("ניסיון חוזר"));
  await waitFor(() => expect(screen.getByText("נוספו לאחרונה")).toBeTruthy());
  expect(screen.queryByText("לא הצלחנו לטעון את המתכונים")).toBeNull();
});

it("still shows the recipes when the planned cook cannot be read", async () => {
  loadPlannedCook.mockRejectedValueOnce(new Error("storage"));
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("נוספו לאחרונה")).toBeTruthy());
  expect(screen.queryByText("לא הצלחנו לטעון את המתכונים")).toBeNull();
});

it("says one recipe in the singular", async () => {
  mockRows = [row(1, "פשטידה")];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("חיפוש במתכון אחד")).toBeTruthy());
  mockRows = [row(1, "פשטידה"), row(2, "קציצות"), row(3, "לברק"), row(4, "מג׳דרה")];
});
