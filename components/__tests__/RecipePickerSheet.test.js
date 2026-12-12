jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import RecipePickerSheet from "../RecipePickerSheet";

it("an empty recipe book offers adding the first recipe", () => {
  const onAdd = jest.fn();
  render(<RecipePickerSheet visible title="ארוחת ערב" recipes={[]} onPick={jest.fn()} onClose={jest.fn()} onAdd={onAdd} />);
  expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy();
  fireEvent.press(screen.getByText("הוספת מתכון"));
  expect(onAdd).toHaveBeenCalled();
});

it("without an add action the empty text is shown alone", () => {
  render(<RecipePickerSheet visible title="x" recipes={[]} onPick={jest.fn()} onClose={jest.fn()} />);
  expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy();
  expect(screen.queryByText("הוספת מתכון")).toBeNull();
});
