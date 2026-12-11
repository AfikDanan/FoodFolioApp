jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-clipboard", () => ({}));
jest.mock("../../components/CaptionReader", () => () => null);
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("../../util/database", () => ({
  fetchAllCategories: jest.fn(async () => [{ id: 1, name: "עיקריות" }]),
  insertRecipeWithCategories: jest.fn(),
}));
jest.mock("../../util/importRecipe", () => ({
  importFromUrl: jest.fn(),
  importFromImages: jest.fn(),
  importFromPdf: jest.fn(async () => []),
  importFromText: jest.fn(),
  toDraft: (x) => x,
  MAX_SCREENSHOTS: 4,
}));

import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import { importFromPdf } from "../../util/importRecipe";
import AddRecipeScreen from "../AddRecipeScreen";

const open = (params) =>
  render(<AddRecipeScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn() }} route={{ params }} />);

beforeEach(() => jest.clearAllMocks());

it('start="pdf" opens the document picker for PDFs and imports the chosen file', async () => {
  DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///tmp/r.pdf" }] });
  open({ start: "pdf", at: 1 });
  await waitFor(() => expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledTimes(1));
  expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith(expect.objectContaining({ type: "application/pdf" }));
  await waitFor(() => expect(importFromPdf).toHaveBeenCalledWith("file:///tmp/r.pdf", ["עיקריות"]));
});

it("cancelling the document picker imports nothing", async () => {
  DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
  open({ start: "pdf", at: 2 });
  await waitFor(() => expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledTimes(1));
  expect(importFromPdf).not.toHaveBeenCalled();
});
