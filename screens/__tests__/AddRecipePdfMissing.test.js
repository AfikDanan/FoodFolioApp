jest.mock("../../components/ScreenStatusBar", () => () => null);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-clipboard", () => ({}));
jest.mock("../../components/CaptionReader", () => () => null);
jest.mock("expo-image-picker", () => ({}));
jest.mock("../../util/database", () => ({
  fetchAllCategories: jest.fn(async () => [{ id: 1, name: "עיקריות" }]),
  fetchAllRecipesWithCategories: jest.fn(async () => []),
  insertRecipeWithCategories: jest.fn(),
}));
jest.mock("../../util/importRecipe", () => ({
  importFromUrl: jest.fn(),
  importFromImages: jest.fn(),
  importFromPdf: jest.fn(async () => []),
  importFromText: jest.fn(),
  toDraft: (x) => x,
  normalizeUrl: (x) => x,
  sameSource: jest.fn(() => false),
  MAX_SCREENSHOTS: 4,
}));
// a dev client built without the native module: requiring it throws
jest.doMock("expo-document-picker", () => {
  throw new Error("Cannot find native module 'ExpoDocumentPicker'");
});

import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import { ToastProvider } from "../../components/UI/kit";
import { importFromPdf } from "../../util/importRecipe";
import AddRecipeScreen from "../AddRecipeScreen";

it("shows an update hint, stays on the form and does not console.error when the picker module is missing", async () => {
  const err = jest.spyOn(console, "error").mockImplementation(() => {});
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  const r = render(
    <ToastProvider>
      <AddRecipeScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn() }} route={{ params: { start: "pdf", at: 1 } }} />
    </ToastProvider>
  );
  await waitFor(() => expect(r.getByText("ייבוא PDF דורש עדכון של האפליקציה")).toBeTruthy());
  expect(importFromPdf).not.toHaveBeenCalled();
  expect(err).not.toHaveBeenCalled();
});
