import React from "react";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import CookingModeScreen from "../CookingModeScreen";

jest.mock("../../util/database", () => ({
  fetchRecipeById: jest.fn(async () => ({
    id: 1,
    title: "מרק",
    servings: 4,
    ingredients: "[]",
    instructions: JSON.stringify({ 1: "קוצצים בצל.", 2: "מטגנים.", 3: "מגישים." }),
  })),
}));
jest.mock("../../util/timerAlerts", () => ({
  scheduleTimerAlert: jest.fn(async () => "id"),
  cancelTimerAlert: jest.fn(async () => {}),
  cancelAllTimerAlerts: jest.fn(async () => {}),
  warnIfSilent: jest.fn(),
  setCookingScreenActive: jest.fn(),
}));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return { useFocusEffect: (cb) => useEffect(cb, [cb]) };
});
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => ({ width: 400, height: 800, scale: 1, fontScale: 1 }),
}));

const LEFT = { nativeEvent: { pageX: 50 } };
const RIGHT = { nativeEvent: { pageX: 350 } };

const open = async () => {
  const navigation = { goBack: jest.fn() };
  const screen = render(<CookingModeScreen navigation={navigation} route={{ params: { recipeId: 1 } }} />);
  await waitFor(() => expect(screen.getByText("שלב 1 מתוך 3")).toBeTruthy());
  return { screen, navigation };
};

it("tapping the left half goes to the next step, the right half goes back", async () => {
  const { screen } = await open();
  fireEvent.press(screen.getByTestId("step-tap"), LEFT);
  expect(screen.getByText("שלב 2 מתוך 3")).toBeTruthy();
  fireEvent.press(screen.getByTestId("step-tap"), RIGHT);
  expect(screen.getByText("שלב 1 מתוך 3")).toBeTruthy();
});

it("a right tap on the first step stays", async () => {
  const { screen } = await open();
  fireEvent.press(screen.getByTestId("step-tap"), RIGHT);
  expect(screen.getByText("שלב 1 מתוך 3")).toBeTruthy();
});

it("a left tap on the last step stays and does not finish", async () => {
  const { screen, navigation } = await open();
  fireEvent.press(screen.getByTestId("step-tap"), LEFT);
  fireEvent.press(screen.getByTestId("step-tap"), LEFT);
  expect(screen.getByText("שלב 3 מתוך 3")).toBeTruthy();
  fireEvent.press(screen.getByTestId("step-tap"), LEFT);
  expect(screen.getByText("שלב 3 מתוך 3")).toBeTruthy();
  expect(navigation.goBack).not.toHaveBeenCalled();
});

it("shows which part of the dish the step is in", async () => {
  const { fetchRecipeById } = require("../../util/database");
  fetchRecipeById.mockResolvedValueOnce({
    ...(await fetchRecipeById()),
    instructions: JSON.stringify({ 1: { text: "מקציפים.", group: "לקרם" }, 2: { text: "ממיסים.", group: "לגנאש" }, 3: "מגישים." }),
  });
  const { screen } = await open();
  expect(screen.getByText("לקרם")).toBeTruthy();
  fireEvent.press(screen.getByTestId("step-tap"), LEFT);
  expect(screen.getByText("לגנאש")).toBeTruthy();
  expect(screen.queryByText("לקרם")).toBeNull();
});
