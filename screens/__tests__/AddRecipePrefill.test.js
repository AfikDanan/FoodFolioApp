jest.mock("../../components/ScreenStatusBar", () => () => null);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-clipboard", () => ({}));
jest.mock("expo-image-picker", () => ({}));
jest.mock("../../util/database", () => ({
  fetchAllCategories: jest.fn(async () => [{ id: 1, name: "עיקריות" }]),
  fetchAllRecipesWithCategories: jest.fn(async () => []),
  insertRecipeWithCategories: jest.fn(),
}));
jest.mock("../../util/importRecipe", () => ({
  importFromUrl: jest.fn(),
  importFromImages: jest.fn(),
  importFromPdf: jest.fn(),
  importFromText: jest.fn(),
  toDraft: (x) => x,
  normalizeUrl: (x) => x,
  sameSource: jest.fn(() => false),
  MAX_SCREENSHOTS: 4,
}));

import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import { importFromUrl } from "../../util/importRecipe";
import AddRecipeScreen from "../AddRecipeScreen";

const open = (params) =>
  render(<AddRecipeScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn() }} route={{ params }} />);

it('start="link" with a prefill fills the link and the pasted text without importing', async () => {
  const screen = open({ start: "link", prefill: { url: "https://www.tiktok.com/@a/video/1", text: "קציצות מעולות" }, at: 1 });
  await waitFor(() => expect(screen.getByDisplayValue("https://www.tiktok.com/@a/video/1")).toBeTruthy());
  expect(screen.getByDisplayValue("קציצות מעולות")).toBeTruthy();
  expect(screen.getByText("ייבוא המתכון")).toBeTruthy();
  expect(importFromUrl).not.toHaveBeenCalled();
});
