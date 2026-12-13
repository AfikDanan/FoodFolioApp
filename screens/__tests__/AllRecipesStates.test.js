import React from "react";
import { Alert } from "react-native";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import AllRecipesScreen from "../AllRecipesScreen";
import { fetchAllRecipesWithCategories, fetchAllCategories, deleteCategoryById } from "../../util/database";

const mockToast = jest.fn();
const recipe = (id, title) => ({ id, title, categoryNames: "עיקריות", ingredients: "[]", tags: "[]", instructions: "{}" });

jest.mock("../../util/database", () => ({
  fetchAllRecipesWithCategories: jest.fn(),
  fetchAllCategories: jest.fn(),
  deleteCategoryById: jest.fn(),
}));
jest.mock("../../util/shareRecipes", () => ({ shareRecipes: jest.fn() }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: ({ children }) => children }));
jest.mock("../../components/UI/kit", () => ({ ...jest.requireActual("../../components/UI/kit"), useToast: () => mockToast }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  return { useFocusEffect: (cb) => React.useEffect(cb, []) };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const open = () => render(<AllRecipesScreen navigation={{ navigate: jest.fn() }} route={{ params: {} }} />);

beforeEach(() => {
  fetchAllRecipesWithCategories.mockResolvedValue([recipe(1, "פשטידה")]);
  fetchAllCategories.mockResolvedValue([{ id: 1, name: "עיקריות" }, { id: 2, name: "קינוחים" }]);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("shows a loading state until the recipes arrive, not the empty message", async () => {
  const screen = open();
  expect(screen.getByTestId("recipes-loading")).toBeTruthy();
  expect(screen.queryByText("עדיין אין מתכונים")).toBeNull();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  expect(screen.queryByTestId("recipes-loading")).toBeNull();
});

it("shows an error with a retry when loading fails", async () => {
  fetchAllRecipesWithCategories.mockRejectedValueOnce(new Error("db"));
  const screen = open();
  await waitFor(() => expect(screen.getByText("לא הצלחנו לטעון את המתכונים")).toBeTruthy());
  expect(screen.queryByText("עדיין אין מתכונים")).toBeNull();
  fireEvent.press(screen.getByText("ניסיון חוזר"));
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
});

it("uses the singular for a single recipe in a category", async () => {
  const screen = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getByText("קטגוריות"));
  expect(screen.getAllByText("מתכון אחד")).toHaveLength(2); // header and the category tile
  expect(screen.getByText("0 מתכונים")).toBeTruthy();
});

it("tells the user when deleting a category fails", async () => {
  deleteCategoryById.mockRejectedValueOnce(new Error("db"));
  const screen = open();
  await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
  fireEvent.press(screen.getByText("קטגוריות"));
  fireEvent(screen.getByText("קינוחים"), "longPress");
  const buttons = Alert.alert.mock.calls[0][2];
  await buttons.find((b) => b.text === "מחיקה").onPress();
  expect(mockToast).toHaveBeenCalledWith("לא הצלחנו למחוק את הקטגוריה. נסו שוב");
});

describe("search and picking recipes to share", () => {
  const { shareRecipes } = require("../../util/shareRecipes");
  const rows = [
    { ...recipe(1, "פשטידה"), ingredients: JSON.stringify([{ name: "תרד" }]), tags: JSON.stringify(["צמחוני"]) },
    { ...recipe(2, "קציצות"), categoryNames: "קינוחים" },
    recipe(3, "סלט"),
  ];

  it("searches by name, ingredient and tag, and filters by category chip", async () => {
    fetchAllRecipesWithCategories.mockResolvedValue(rows);
    const screen = open();
    await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
    const box = screen.getByPlaceholderText("שם מתכון, מרכיב או תגית");
    fireEvent.changeText(box, "תרד");
    expect(screen.getByText("פשטידה")).toBeTruthy();
    expect(screen.queryByText("קציצות")).toBeNull();
    fireEvent.changeText(box, "צמחוני");
    expect(screen.queryByText("סלט")).toBeNull();
    fireEvent.changeText(box, "");
    fireEvent.press(screen.getByLabelText("קינוחים · 1"));
    expect(screen.getByText("קציצות")).toBeTruthy();
    expect(screen.queryByText("פשטידה")).toBeNull();
  });

  it("shows the category chips and no suggestion chip on the recipes page", async () => {
    fetchAllRecipesWithCategories.mockResolvedValue(rows);
    const screen = open();
    await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
    expect(screen.getByLabelText("הכל · 3")).toBeTruthy();
    expect(screen.queryByLabelText(/מוצע ל/)).toBeNull();
  });

  it("picks recipes with checkboxes and shares them", async () => {
    fetchAllRecipesWithCategories.mockResolvedValue(rows);
    shareRecipes.mockResolvedValue();
    const screen = open();
    await waitFor(() => expect(screen.getByText("פשטידה")).toBeTruthy());
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.press(screen.getByText("שיתוף כמה"));
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    fireEvent.press(screen.getByLabelText("פשטידה"));
    fireEvent.press(screen.getByLabelText("סלט"));
    expect(screen.getByLabelText("פשטידה").props.accessibilityState.selected).toBe(true);
    fireEvent.press(screen.getByText("שיתוף 2 מתכונים כ-PDF"));
    await waitFor(() => expect(shareRecipes).toHaveBeenCalled());
    expect(shareRecipes.mock.calls[0][0].map((r) => r.id)).toEqual([1, 3]);
    await waitFor(() => expect(screen.queryAllByRole("checkbox")).toHaveLength(0));
  });
});
