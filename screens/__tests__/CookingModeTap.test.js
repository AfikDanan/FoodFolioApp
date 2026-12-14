import React from "react";
import { Dimensions } from "react-native";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import CookingModeScreen from "../CookingModeScreen";

jest.mock("../../util/database", () => ({
  fetchRecipeById: jest.fn(async () => ({
    id: 1,
    title: "עוגה",
    servings: 4,
    ingredients: "[]",
    instructions: JSON.stringify({
      1: { text: "מקציפים.", group: "לקרם" },
      2: { text: "מבשלים 10 דקות.", group: "לגנאש" },
      3: { text: "שופכים.", group: "לגנאש" },
    }),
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

const { width } = Dimensions.get("window");
const open = async () => {
  const navigation = { goBack: jest.fn() };
  const screen = render(<CookingModeScreen navigation={navigation} route={{ params: { recipeId: 1 } }} />);
  await waitFor(() => expect(screen.getByText("שלב 1 מתוך 3")).toBeTruthy());
  const tap = (pageX) => fireEvent.press(screen.getByTestId("step-tap-area"), { nativeEvent: { pageX } });
  return { screen, navigation, left: () => tap(width * 0.2), right: () => tap(width * 0.8) };
};

it("a tap on the left goes to the next step and on the right to the previous one", async () => {
  const { screen, left, right } = await open();
  left();
  expect(screen.getByText("שלב 2 מתוך 3")).toBeTruthy();
  left();
  expect(screen.getByText("שלב 3 מתוך 3")).toBeTruthy();
  right();
  expect(screen.getByText("שלב 2 מתוך 3")).toBeTruthy();
});

it("taps stop at the first and the last step, and never leave the recipe", async () => {
  const { screen, navigation, left, right } = await open();
  right();
  expect(screen.getByText("שלב 1 מתוך 3")).toBeTruthy();
  for (let i = 0; i < 5; i++) left();
  expect(screen.getByText("שלב 3 מתוך 3")).toBeTruthy();
  expect(navigation.goBack).not.toHaveBeenCalled();
});

it("starting a timer does not change the step", async () => {
  const { screen, left } = await open();
  left();
  fireEvent.press(screen.getByText("הפעלת טיימר"));
  expect(screen.getByText("שלב 2 מתוך 3")).toBeTruthy();
});

it("shows which part of the dish the step is in", async () => {
  const { screen, left } = await open();
  expect(screen.getByText("לקרם")).toBeTruthy();
  left();
  expect(screen.getByText("לגנאש")).toBeTruthy();
  expect(screen.queryByText("לקרם")).toBeNull();
});
