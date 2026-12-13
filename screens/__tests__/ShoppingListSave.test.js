import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import ShoppingListScreen from "../ShoppingListScreen";
import { loadShoppingList, persistShoppingList } from "../../util/shopping";

const mockToast = jest.fn();
jest.mock("../../util/shopping", () => ({
  ...jest.requireActual("../../util/shopping"),
  loadShoppingList: jest.fn(),
  persistShoppingList: jest.fn(),
}));
jest.mock("../../components/UI/kit", () => ({ ...jest.requireActual("../../components/UI/kit"), useToast: () => mockToast }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  return { useFocusEffect: (cb) => React.useEffect(cb, []) };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

it("restores the list and says so when saving fails", async () => {
  loadShoppingList.mockResolvedValue([{ name: "חלב", quantity: 1, unit: "", department: "מוצרי חלב וביצים", checked: false }]);
  persistShoppingList.mockRejectedValue(new Error("db"));
  const screen = render(<ShoppingListScreen navigation={{ navigate: jest.fn() }} />);
  await waitFor(() => expect(screen.getByText("חלב")).toBeTruthy());
  fireEvent.changeText(screen.getByPlaceholderText(/.+/), "ביצים");
  fireEvent.press(screen.getByLabelText("הוספה"));
  await waitFor(() => expect(mockToast).toHaveBeenCalledWith("לא הצלחנו לשמור את הרשימה. נסו שוב"));
  expect(screen.queryByText("ביצים")).toBeNull();
  expect(mockToast).not.toHaveBeenCalledWith(expect.stringContaining("נוסף"));
});

it("shows an error with a retry instead of an empty list when the list cannot be read", async () => {
  persistShoppingList.mockClear();
  loadShoppingList.mockRejectedValueOnce(new Error("db")).mockResolvedValueOnce([]);
  const screen = render(<ShoppingListScreen navigation={{ navigate: jest.fn() }} />);
  await waitFor(() => expect(screen.getByText("לא הצלחנו לטעון את רשימת הקניות")).toBeTruthy());
  expect(screen.queryByPlaceholderText(/.+/)).toBeNull(); // nothing to add to, so nothing can overwrite the saved list
  fireEvent.press(screen.getByText("ניסיון חוזר"));
  await waitFor(() => expect(screen.getByPlaceholderText(/.+/)).toBeTruthy());
  expect(screen.queryByText("לא הצלחנו לטעון את רשימת הקניות")).toBeNull();
  expect(persistShoppingList).not.toHaveBeenCalled();
});
