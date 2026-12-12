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

const recipe = (id, title, fridge) => ({
  id, title, cat: ["עיקריות"], tags: [], time: 45, servings: 4, fridge, steps: ["א", "ב"], row: { ingredients: "[]" },
});
const recipes = [recipe(1, "מג׳דרה", 5), recipe(2, "פסטה", 1)];
const mount = (onClose = jest.fn()) =>
  render(<BatchCooking recipes={recipes} meals={["צהריים", "ערב"]} session={null} onSave={jest.fn()} onShopping={jest.fn()} onCookNow={jest.fn()} toast={jest.fn()} onClose={onClose} />);

it("walks the glass steps and shows fridge life as plain footnotes", () => {
  const onClose = mount();
  expect(screen.getByText("מתי מבשלים?")).toBeTruthy();
  fireEvent.press(screen.getByText("המשך"));
  expect(screen.getByText("מה מבשלים?")).toBeTruthy();
  expect(screen.getByText(/5 ימים במקרר/)).toBeTruthy();
  expect(screen.getByText(/עדיף טרי/)).toBeTruthy();
  expect(screen.getByText("בחרו לפחות מתכון אחד")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("מג׳דרה"));
  expect(screen.getByText("המשך")).toBeTruthy();
  fireEvent.press(screen.getByLabelText("חזרה"));
  expect(screen.getByText("מתי מבשלים?")).toBeTruthy();
});

it("close button calls onClose on the first step", () => {
  const onClose = jest.fn();
  mount(onClose);
  fireEvent.press(screen.getByLabelText("סגירה"));
  expect(onClose).toHaveBeenCalled();
});

describe("no dead end on 'מה מבשלים?'", () => {
  const open = (list, onAddRecipe) => {
    render(<BatchCooking recipes={list} meals={["ערב"]} session={null} onSave={jest.fn()} onShopping={jest.fn()} onCookNow={jest.fn()} onAddRecipe={onAddRecipe} toast={jest.fn()} onClose={jest.fn()} />);
    fireEvent.press(screen.getByText("המשך"));
  };
  it("offers adding a recipe when none can be cooked", () => {
    const onAdd = jest.fn();
    open([], onAdd);
    expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy();
    fireEvent.press(screen.getByText("הוספת מתכון"));
    expect(onAdd).toHaveBeenCalled();
  });
  it("offers clearing the search when it finds nothing", () => {
    open([recipe(1, "מג׳דרה", 5)]);
    fireEvent.press(screen.getByLabelText("חיפוש"));
    fireEvent.changeText(screen.getByLabelText("חיפוש מתכון"), "zzz");
    expect(screen.getByText("לא נמצאו מתכונים")).toBeTruthy();
    fireEvent.press(screen.getByText("ניקוי סינון"));
    expect(screen.getByLabelText("מג׳דרה")).toBeTruthy();
  });
});
