jest.mock("../../components/ScreenStatusBar", () => () => null);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-clipboard", () => ({}));
jest.mock("../../components/CaptionReader", () => () => null);
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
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

import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import * as DocumentPicker from "expo-document-picker";
import { importFromPdf, importFromUrl } from "../../util/importRecipe";
import AddRecipeScreen from "../AddRecipeScreen";

const open = (params) =>
  render(<AddRecipeScreen navigation={{ navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn() }} route={{ params }} />);

beforeEach(() => jest.clearAllMocks());

it('start="pdf" opens the document picker for PDFs and imports the chosen file', async () => {
  DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///tmp/r.pdf" }] });
  open({ start: "pdf", at: 1 });
  await waitFor(() => expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledTimes(1));
  expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledWith(expect.objectContaining({ type: "application/pdf" }));
  await waitFor(() => expect(importFromPdf).toHaveBeenCalledWith("file:///tmp/r.pdf", ["עיקריות"], expect.anything()));
});

it("cancelling the document picker imports nothing", async () => {
  DocumentPicker.getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
  open({ start: "pdf", at: 2 });
  await waitFor(() => expect(DocumentPicker.getDocumentAsync).toHaveBeenCalledTimes(1));
  expect(importFromPdf).not.toHaveBeenCalled();
});

describe("unsaved draft and duplicates", () => {
  const { Alert } = require("react-native");
  const { act, fireEvent } = require("@testing-library/react-native");
  const { fetchAllRecipesWithCategories, insertRecipeWithCategories } = require("../../util/database");
  const draft = { title: "עוגה", totalTime: "1", servings: 4, ingredients: [], tags: [], steps: [], sourceUrl: null };

  const shared = (at, url) => ({ shared: { url }, at });
  const screen = (params, nav = {}) => {
    const navigation = { navigate: jest.fn(), goBack: jest.fn(), reset: jest.fn(), ...nav };
    const r = render(<AddRecipeScreen navigation={navigation} route={{ params }} />);
    return { navigation, ...r };
  };

  it("asks before a new share replaces a draft under review", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    importFromUrl.mockResolvedValue(draft);
    const { navigation, rerender, findByText } = screen(shared(1, "https://a.com/x"));
    await findByText("בדיקה לפני שמירה");
    rerender(<AddRecipeScreen navigation={navigation} route={{ params: shared(2, "https://b.com/y") }} />);
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(importFromUrl).toHaveBeenCalledTimes(1);
    act(() => Alert.alert.mock.calls[0][2][1].onPress());
    await waitFor(() => expect(importFromUrl).toHaveBeenCalledTimes(2));
  });

  it("a swipe or back press (beforeRemove) with a draft asks first, then leaves once confirmed", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    importFromUrl.mockResolvedValue(draft);
    let onRemove;
    const dispatch = jest.fn();
    const addListener = jest.fn((name, cb) => {
      if (name === "beforeRemove") onRemove = cb;
      return () => {};
    });
    const { findByText } = screen(shared(1, "https://a.com/x"), { addListener, dispatch });
    await findByText("בדיקה לפני שמירה");
    const action = { type: "GO_BACK" };
    const e = { preventDefault: jest.fn(), data: { action } };
    onRemove(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(dispatch).not.toHaveBeenCalled();
    act(() => Alert.alert.mock.calls[0][2][1].onPress());
    expect(dispatch).toHaveBeenCalledWith(action);
    // once confirmed, the re-dispatched removal is not asked about again
    const again = { preventDefault: jest.fn(), data: { action } };
    onRemove(again);
    expect(again.preventDefault).not.toHaveBeenCalled();
  });

  it("ignores the result of an import that was cancelled", async () => {
    let resolve;
    importFromUrl.mockReturnValue(new Promise((r) => (resolve = r)));
    const { findByText, queryByText } = screen(shared(1, "https://a.com/x"));
    fireEvent.press(await findByText("ביטול"));
    await act(async () => resolve(draft));
    expect(queryByText("בדיקה לפני שמירה")).toBeNull();
  });

  it("offers to open the recipe that already came from the same link", async () => {
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const { sameSource } = require("../../util/importRecipe");
    sameSource.mockReturnValue(true);
    fetchAllRecipesWithCategories.mockResolvedValue([{ id: 7, title: "ישנה", source_url: "https://a.com/x" }]);
    importFromUrl.mockResolvedValue({ ...draft, sourceUrl: "https://a.com/x" });
    const { navigation, findByText } = screen(shared(1, "https://a.com/x"));
    fireEvent.press(await findByText("שמירה למתכונים"));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(insertRecipeWithCategories).not.toHaveBeenCalled();
    Alert.alert.mock.calls[0][2][1].onPress();
    expect(navigation.navigate).toHaveBeenCalledWith("RecipeDisplay", { recipeId: 7 });
  });

  it("keeps a running cooking session on the stack after saving", async () => {
    sameSourceOff();
    insertRecipeWithCategories.mockResolvedValue(9);
    importFromUrl.mockResolvedValue(draft);
    const cook = { key: "k1", name: "CookTogether", params: { a: 1 } };
    const { navigation, findByText } = screen(shared(1, "https://a.com/x"), {
      getState: () => ({ routes: [{ name: "Home" }, cook, { name: "AddRecipe" }] }),
    });
    fireEvent.press(await findByText("שמירה למתכונים"));
    await waitFor(() => expect(navigation.reset).toHaveBeenCalled());
    const arg = navigation.reset.mock.calls[0][0];
    expect(arg.routes.map((r) => r.name)).toEqual(["Home", "CookTogether", "RecipeDisplay"]);
    expect(arg.index).toBe(2);
  });

  function sameSourceOff() {
    require("../../util/importRecipe").sameSource.mockReturnValue(false);
    fetchAllRecipesWithCategories.mockResolvedValue([]);
  }
});
