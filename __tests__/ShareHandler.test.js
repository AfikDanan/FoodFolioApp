import React from "react";
import { Platform, ToastAndroid } from "react-native";
import { render, waitFor } from "@testing-library/react-native";
import { ShareHandler, navigationRef } from "../App";
import { enqueueShare } from "../util/importQueue";
import { askImportPermission } from "../util/importAlerts";
import { moveToBack } from "../util/appTask";

let mockIntent = { hasShareIntent: false, shareIntent: null, resetShareIntent: jest.fn() };
const mockToast = jest.fn();

jest.mock("expo-font", () => ({ useFonts: jest.fn() }));
jest.mock("@expo-google-fonts/heebo", () => ({}));
jest.mock("expo-status-bar", () => ({ StatusBar: () => null }));
jest.mock("expo-constants", () => ({ appOwnership: "expo" }));
jest.mock("expo-notifications", () => ({ setNotificationHandler: jest.fn() }));
jest.mock("expo-share-intent", () => ({
  ShareIntentProvider: ({ children }) => children,
  useShareIntentContext: () => mockIntent,
}));
jest.mock("react-native-safe-area-context", () => require("react-native-safe-area-context/jest/mock").default);
jest.mock("@react-navigation/native", () => ({
  NavigationContainer: ({ children }) => children,
  createNavigationContainerRef: () => ({ navigate: jest.fn() }),
}));
jest.mock("@react-navigation/stack", () => ({
  createStackNavigator: () => ({ Navigator: () => null, Screen: () => null }),
  CardStyleInterpolators: {},
}));
jest.mock("../components/UI/kit", () => ({ ToastProvider: ({ children }) => children, useToast: () => mockToast }));
jest.mock("../components/CaptionReaderHost", () => () => null);
jest.mock("../components/NotificationRouter", () => () => null);
jest.mock("../util/database", () => ({ initDB: jest.fn() }));
jest.mock("../util/shopping", () => ({ loadShoppingList: jest.fn() }));
jest.mock("../util/mealSettings", () => ({ loadMeals: jest.fn() }));
jest.mock("../util/prefs", () => ({ loadPrefs: jest.fn() }));
jest.mock("../util/timerAlerts", () => ({ notificationBehavior: jest.fn() }));
jest.mock("../util/importQueue", () => ({ enqueueShare: jest.fn(), startImportQueue: jest.fn(() => () => {}) }));
jest.mock("../util/importAlerts", () => ({ askImportPermission: jest.fn(async () => true) }));
jest.mock("../util/appTask", () => ({ moveToBack: jest.fn() }));
jest.mock("../components/MyTabs", () => () => null);
jest.mock("../screens/EditRecipeScreen", () => () => null);
jest.mock("../screens/RecipeDetailScreen", () => () => null);
jest.mock("../screens/CookingModeScreen", () => () => null);
jest.mock("../screens/CookTogetherScreen", () => () => null);
jest.mock("../screens/QuickCookScreen", () => () => null);
jest.mock("../screens/AddRecipeScreen", () => () => null);
jest.mock("../screens/AddCategory/AddCategoryScreen", () => () => null);
jest.mock("../screens/SettingsScreen", () => () => null);

const share = (shareIntent) => {
  mockIntent = { hasShareIntent: true, shareIntent, resetShareIntent: jest.fn() };
  render(<ShareHandler ready />);
  return mockIntent;
};
const link = { webUrl: "https://www.instagram.com/reel/abc/", text: "קציצות מעולות" };

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = "android";
  jest.spyOn(ToastAndroid, "show").mockImplementation(() => {});
  enqueueShare.mockResolvedValue({ status: "queued", jobId: 1 });
  moveToBack.mockReturnValue(true);
});
afterEach(() => jest.restoreAllMocks());

it("a shared link is imported in the background: queued, then the app goes back, nothing opens", async () => {
  const intent = share(link);
  await waitFor(() => expect(moveToBack).toHaveBeenCalled());
  expect(enqueueShare).toHaveBeenCalledWith({ url: link.webUrl, text: "קציצות מעולות" });
  expect(askImportPermission).toHaveBeenCalled();
  expect(ToastAndroid.show).toHaveBeenCalledWith("FoodFolio שומרת את המתכון ברקע", ToastAndroid.SHORT);
  expect(navigationRef.navigate).not.toHaveBeenCalled();
  expect(intent.resetShareIntent).toHaveBeenCalled();
});

it("a link already saved also goes back on Android (the notification says so)", async () => {
  enqueueShare.mockResolvedValue({ status: "duplicate", recipeId: 7 });
  share(link);
  await waitFor(() => expect(moveToBack).toHaveBeenCalled());
  expect(navigationRef.navigate).not.toHaveBeenCalled();
});

it("a link shared as text is found in it", async () => {
  share({ text: "תראו https://example.com/cake מעולה" });
  await waitFor(() => expect(enqueueShare).toHaveBeenCalledWith({ url: "https://example.com/cake", text: "תראו מעולה" }));
});

it("on iOS the app stays open: Home and an in-app message", async () => {
  Platform.OS = "ios";
  share(link);
  await waitFor(() => expect(navigationRef.navigate).toHaveBeenCalledWith("Home"));
  expect(mockToast).toHaveBeenCalledWith("שומרים את המתכון ברקע");
  expect(moveToBack).not.toHaveBeenCalled();
});

it("on iOS a link already saved opens that recipe", async () => {
  Platform.OS = "ios";
  enqueueShare.mockResolvedValue({ status: "duplicate", recipeId: 7 });
  share(link);
  await waitFor(() => expect(navigationRef.navigate).toHaveBeenCalledWith("RecipeDisplay", { recipeId: 7 }));
});

it("on Android without the native module the app stays open too", async () => {
  moveToBack.mockReturnValue(false);
  share(link);
  await waitFor(() => expect(navigationRef.navigate).toHaveBeenCalledWith("Home"));
  expect(mockToast).toHaveBeenCalledWith("שומרים את המתכון ברקע");
});

it("asks for notification permission before the link is queued", async () => {
  share(link);
  await waitFor(() => expect(enqueueShare).toHaveBeenCalled());
  expect(askImportPermission.mock.invocationCallOrder[0]).toBeLessThan(enqueueShare.mock.invocationCallOrder[0]);
});

it("when the link cannot be queued, the Add Recipe screen takes it", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  enqueueShare.mockRejectedValue(new Error("db"));
  share(link);
  await waitFor(() =>
    expect(navigationRef.navigate).toHaveBeenCalledWith("AddRecipe", { shared: { url: link.webUrl, text: "קציצות מעולות" }, at: expect.any(Number) })
  );
});

it("a PDF still opens Add Recipe for review", () => {
  share({ files: [{ path: "/data/r.pdf", mimeType: "application/pdf" }] });
  expect(navigationRef.navigate).toHaveBeenCalledWith("AddRecipe", { shared: { pdf: "file:///data/r.pdf" }, at: expect.any(Number) });
  expect(enqueueShare).not.toHaveBeenCalled();
});

it("screenshots and plain text still open Add Recipe for review", () => {
  share({ files: [{ path: "/data/a.jpg", mimeType: "image/jpeg" }] });
  expect(navigationRef.navigate).toHaveBeenLastCalledWith("AddRecipe", { shared: { images: ["file:///data/a.jpg"] }, at: expect.any(Number) });
  share({ text: "חצי קילו קמח, שלוש ביצים, כוס סוכר ושמן" });
  expect(navigationRef.navigate).toHaveBeenLastCalledWith(
    "AddRecipe",
    { shared: { url: null, text: "חצי קילו קמח, שלוש ביצים, כוס סוכר ושמן" }, at: expect.any(Number) }
  );
  expect(enqueueShare).not.toHaveBeenCalled();
});

it("does nothing before the navigator is ready", () => {
  mockIntent = { hasShareIntent: true, shareIntent: link, resetShareIntent: jest.fn() };
  render(<ShareHandler ready={false} />);
  expect(enqueueShare).not.toHaveBeenCalled();
});
