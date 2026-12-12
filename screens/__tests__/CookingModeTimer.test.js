import React from "react";
import { Alert } from "react-native";
import { render, waitFor, fireEvent, act } from "@testing-library/react-native";
import CookingModeScreen, { timerSeconds } from "../CookingModeScreen";
import { cancelAllTimerAlerts, cancelTimerAlert, scheduleTimerAlert } from "../../util/timerAlerts";

jest.mock("../../util/database", () => ({
  fetchRecipeById: jest.fn(async () => ({
    id: 1,
    title: "מרק",
    servings: 4,
    ingredients: "[]",
    instructions: JSON.stringify({ 1: "מבשלים 10 דקות." }),
  })),
}));
jest.mock("../../util/timerAlerts", () => ({
  scheduleTimerAlert: jest.fn(async () => "id"),
  cancelTimerAlert: jest.fn(async () => {}),
  cancelAllTimerAlerts: jest.fn(async () => {}),
  setCookingScreenActive: jest.fn(),
}));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return { useFocusEffect: (cb) => useEffect(cb, [cb]) };
});
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const T0 = 1_800_000_000_000;
let nowMs;
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: ["setImmediate", "clearImmediate", "queueMicrotask", "nextTick", "performance"] });
  nowMs = T0;
  jest.spyOn(Date, "now").mockImplementation(() => nowMs);
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const open = async () => {
  const navigation = { goBack: jest.fn() };
  const screen = render(<CookingModeScreen navigation={navigation} route={{ params: { recipeId: 1 } }} />);
  await waitFor(() => expect(screen.getByText("הפעלת טיימר")).toBeTruthy());
  return { screen, navigation };
};

it("timerSeconds counts to endAt while running and reads remaining when stopped", () => {
  expect(timerSeconds({ running: true, endAt: T0 + 90_500, remaining: 600 }, T0)).toBe(91);
  expect(timerSeconds({ running: true, endAt: T0 + 1000, remaining: 600 }, T0 + 5000)).toBe(0);
  expect(timerSeconds({ running: false, endAt: null, remaining: 42 }, T0)).toBe(42);
});

it("keeps the right time after the clock jumps (app was in the background)", async () => {
  const { screen } = await open();
  expect(screen.getByText("10:00")).toBeTruthy();
  fireEvent.press(screen.getByText("הפעלת טיימר"));
  expect(scheduleTimerAlert).toHaveBeenCalledWith(expect.objectContaining({ key: "single:1:0", endAt: T0 + 600_000 }));
  nowMs = T0 + 4 * 60_000; // four minutes pass without a single tick
  act(() => jest.advanceTimersByTime(1000));
  expect(screen.getByText("06:00")).toBeTruthy();
});

it("pause stores the remaining time and resume sets a new end", async () => {
  const { screen } = await open();
  fireEvent.press(screen.getByText("הפעלת טיימר"));
  nowMs = T0 + 100_000;
  fireEvent.press(screen.getByText("השהיה"));
  expect(cancelTimerAlert).toHaveBeenCalledWith("single:1:0");
  nowMs = T0 + 500_000; // paused time does not count
  act(() => jest.advanceTimersByTime(2000));
  expect(screen.getByText("08:20")).toBeTruthy();
  fireEvent.press(screen.getByText("המשך"));
  expect(scheduleTimerAlert).toHaveBeenLastCalledWith(expect.objectContaining({ endAt: nowMs + 500_000 }));
});

it("finishing shows the end state", async () => {
  const { screen } = await open();
  fireEvent.press(screen.getByText("הפעלת טיימר"));
  nowMs = T0 + 700_000;
  act(() => jest.advanceTimersByTime(1000));
  expect(screen.getByText("00:00")).toBeTruthy();
  expect(screen.getByText("שוב")).toBeTruthy();
});

it("the close button goes straight back without a timer, and asks with one", async () => {
  const { screen, navigation } = await open();
  fireEvent.press(screen.getByLabelText("סגירה"));
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
  navigation.goBack.mockClear();
  fireEvent.press(screen.getByText("הפעלת טיימר"));
  fireEvent.press(screen.getByLabelText("סגירה"));
  expect(navigation.goBack).not.toHaveBeenCalled();
  const buttons = Alert.alert.mock.calls[0][2];
  buttons.find((b) => b.text === "לצאת").onPress();
  expect(cancelAllTimerAlerts).not.toHaveBeenCalled();
  expect(navigation.goBack).toHaveBeenCalledTimes(1);
  buttons.find((b) => b.text === "לעצור").onPress();
  expect(cancelAllTimerAlerts).toHaveBeenCalledWith("single:1:");
});

describe("leaving with a running timer", () => {
  it("back (beforeRemove) prompts, then re-dispatches without prompting again; stop cancels this recipe's alerts", async () => {
    const navigation = { goBack: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => () => {}) };
    const screen = render(<CookingModeScreen navigation={navigation} route={{ params: { recipeId: 1 } }} />);
    await waitFor(() => expect(screen.getByText("הפעלת טיימר")).toBeTruthy());
    const listener = navigation.addListener.mock.calls.map((c) => c[1]).pop();
    const idle = { preventDefault: jest.fn(), data: { action: { type: "GO_BACK" } } };
    listener(idle);
    expect(idle.preventDefault).not.toHaveBeenCalled(); // no timer running yet
    fireEvent.press(screen.getByText("הפעלת טיימר"));
    const e = { preventDefault: jest.fn(), data: { action: { type: "GO_BACK" } } };
    listener(e);
    expect(e.preventDefault).toHaveBeenCalled();
    const buttons = Alert.alert.mock.calls[0][2];
    buttons[2].onPress();
    expect(cancelAllTimerAlerts).toHaveBeenCalledWith("single:1:");
    expect(navigation.dispatch).toHaveBeenCalledWith(e.data.action);
    const again = { preventDefault: jest.fn(), data: { action: {} } };
    listener(again);
    expect(again.preventDefault).not.toHaveBeenCalled();
  });

  it("on web uses window.confirm: cancel stays, OK leaves", async () => {
    const RN = require("react-native");
    const orig = RN.Platform.OS;
    RN.Platform.OS = "web";
    global.window = global.window || {};
    const confirm = jest.fn(() => false);
    window.confirm = confirm;
    try {
      const { screen, navigation } = await open();
      fireEvent.press(screen.getByText("הפעלת טיימר"));
      fireEvent.press(screen.getByLabelText("סגירה"));
      expect(confirm).toHaveBeenCalledWith("יש טיימר פעיל. לצאת?");
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(navigation.goBack).not.toHaveBeenCalled();
      confirm.mockReturnValue(true);
      fireEvent.press(screen.getByLabelText("סגירה"));
      expect(navigation.goBack).toHaveBeenCalledTimes(1);
    } finally {
      RN.Platform.OS = orig;
    }
  });

  it("marks the cooking screen active while focused", async () => {
    const { setCookingScreenActive } = require("../../util/timerAlerts");
    const { screen } = await open();
    expect(setCookingScreenActive).toHaveBeenCalledWith(true);
    screen.unmount();
    expect(setCookingScreenActive).toHaveBeenLastCalledWith(false);
  });
});
