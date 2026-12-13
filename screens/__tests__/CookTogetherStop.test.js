import React from "react";
import { Alert } from "react-native";
import { render, waitFor, fireEvent } from "@testing-library/react-native";
import CookTogetherScreen from "../CookTogetherScreen";
import { loadCookRun, saveCookRun } from "../../util/planStore";
import { itemsSignature } from "../../util/cookItems";
import { cancelAllTimerAlerts, cancelTimerAlert, scheduleTimerAlert } from "../../util/timerAlerts";

const mockRow = {
  id: 1,
  title: "פשטידה",
  servings: 4,
  totalTime: "60 דקות",
  categoryNames: "עיקריות",
  ingredients: "[]",
  instructions: JSON.stringify({ 1: "קוצצים את הבצל.", 2: "אופים בתנור 180 מעלות 40 דקות." }),
  tags: "[]",
  est_idx: "[]",
};
jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => [mockRow]) }));
jest.mock("../../util/planStore", () => ({
  loadCookRun: jest.fn(async () => null),
  saveCookRun: jest.fn(async () => {}),
}));
jest.mock("../../util/timerAlerts", () => ({
  scheduleTimerAlert: jest.fn(async () => "id"),
  cancelTimerAlert: jest.fn(async () => {}),
  cancelAllTimerAlerts: jest.fn(async () => {}),
  warnIfSilent: jest.fn(),
  setCookingScreenActive: jest.fn(),
}));
jest.mock("../../util/reminders", () => ({
  cancelCookReminder: jest.fn(async () => {}),
  scheduleCookReminder: jest.fn(async () => "id"),
  reminderTime: () => null,
}));
jest.mock("../../util/prefs", () => {
  const { normalizePrefs } = jest.requireActual("../../util/prefs");
  const prefs = normalizePrefs(null);
  return { usePrefs: () => prefs };
});
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return { useFocusEffect: (cb) => useEffect(cb, [cb]) };
});
jest.mock("expo-keep-awake", () => ({ useKeepAwake: () => {} }));
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));

const items = [{ id: 1, servings: 4 }];
const saved = (run) => ({
  origin: itemsSignature(items),
  items,
  signature: itemsSignature(items),
  run,
  at: Date.now(),
});
const ready = { i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 };

const open = () => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => () => {}) };
  const screen = render(<CookTogetherScreen navigation={navigation} route={{ params: { dishes: items } }} />);
  return { screen, navigation };
};

beforeEach(() => {
  jest.clearAllMocks();
  loadCookRun.mockResolvedValue(null);
});

it("a running timer is scheduled as an alert at its end time, and cleared when it is not running", async () => {
  const endsAt = Date.now() + 20 * 60000;
  loadCookRun.mockResolvedValue(saved([{ i: 1, phase: "waiting", endsAt, left: null, fromTimer: false, since: 0 }]));
  open();
  await waitFor(() => expect(scheduleTimerAlert).toHaveBeenCalled());
  expect(scheduleTimerAlert).toHaveBeenCalledWith({ key: "cook:0", endAt: endsAt, title: "⏰ פשטידה", body: "הטיימר הסתיים" });
  expect(cancelTimerAlert).not.toHaveBeenCalled();
});

it("a paused timer has its alert cancelled", async () => {
  loadCookRun.mockResolvedValue(saved([{ i: 1, phase: "paused", endsAt: null, left: 600000, fromTimer: false, since: 0 }]));
  open();
  await waitFor(() => expect(cancelTimerAlert).toHaveBeenCalledWith("cook:0"));
  expect(scheduleTimerAlert).not.toHaveBeenCalled();
});

describe("leaving a cook in progress", () => {
  const buttons = () => Alert.alert.mock.calls[0][2];
  beforeEach(() => jest.spyOn(Alert, "alert").mockImplementation(() => {}));
  afterEach(() => jest.restoreAllMocks());

  it("asks first; continuing keeps the run, leaving keeps the saved run", async () => {
    loadCookRun.mockResolvedValue(saved([ready]));
    const { screen, navigation } = open();
    await waitFor(() => expect(screen.getByLabelText("יציאה מהבישול")).toBeTruthy());
    await waitFor(() => expect(screen.getByText("מודרך")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
    expect(Alert.alert).toHaveBeenCalledWith("לעצור את הבישול?", "אפשר להמשיך מאותה נקודה אחר כך", expect.any(Array));
    expect(navigation.goBack).not.toHaveBeenCalled();
    expect(buttons().map((b) => b.text)).toEqual(["להמשיך לבשל", "לצאת ולהמשיך אחר כך", "לסיים ולעצור"]);
    saveCookRun.mockClear();
    buttons()[1].onPress();
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
    expect(saveCookRun).not.toHaveBeenCalled();
    expect(cancelAllTimerAlerts).not.toHaveBeenCalled();
  });

  it("stopping clears the saved run and every cook alert, then goes back", async () => {
    loadCookRun.mockResolvedValue(saved([ready]));
    const { screen, navigation } = open();
    await waitFor(() => expect(screen.getByText("מודרך")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
    saveCookRun.mockClear();
    buttons()[2].onPress();
    expect(saveCookRun).toHaveBeenCalledWith(null);
    expect(cancelAllTimerAlerts).toHaveBeenCalledWith("cook:");
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("hardware back (beforeRemove) shows the same confirm and re-dispatches on leave", async () => {
    loadCookRun.mockResolvedValue(saved([ready]));
    const { screen, navigation } = open();
    await waitFor(() => expect(screen.getByText("מודרך")).toBeTruthy());
    const listener = navigation.addListener.mock.calls.map((c) => c[1]).pop();
    const e = { preventDefault: jest.fn(), data: { action: { type: "GO_BACK" } } };
    listener(e);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalled();
    buttons()[1].onPress();
    expect(navigation.dispatch).toHaveBeenCalledWith(e.data.action);
    // the leave itself must not ask again
    const again = { preventDefault: jest.fn(), data: { action: { type: "GO_BACK" } } };
    listener(again);
    expect(again.preventDefault).not.toHaveBeenCalled();
  });

  it("on web uses window.confirm: cancel stays, OK leaves and keeps the run", async () => {
    const RN = require("react-native");
    const orig = RN.Platform.OS;
    RN.Platform.OS = "web";
    global.window = global.window || {};
    window.confirm = jest.fn(() => false);
    try {
      loadCookRun.mockResolvedValue(saved([ready]));
      const { screen, navigation } = open();
      await waitFor(() => expect(screen.getByText("מודרך")).toBeTruthy());
      fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
      expect(window.confirm).toHaveBeenCalledWith("לצאת מהבישול? אפשר להמשיך מאותה נקודה אחר כך");
      expect(Alert.alert).not.toHaveBeenCalled();
      expect(navigation.goBack).not.toHaveBeenCalled();
      window.confirm.mockReturnValue(true);
      fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
      expect(navigation.goBack).toHaveBeenCalledTimes(1);
      expect(cancelAllTimerAlerts).not.toHaveBeenCalled();
      expect(saveCookRun).not.toHaveBeenCalledWith(null);
    } finally {
      RN.Platform.OS = orig;
    }
  });

  it("a fresh saved run of other dishes keeps its cook alerts", async () => {
    loadCookRun.mockResolvedValue({ ...saved([ready]), origin: "other", signature: "other" });
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
    expect(cancelAllTimerAlerts).not.toHaveBeenCalled();
  });

  it("marks the cooking screen active while focused", async () => {
    const { setCookingScreenActive } = require("../../util/timerAlerts");
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
    expect(setCookingScreenActive).toHaveBeenCalledWith(true);
    screen.unmount();
    expect(setCookingScreenActive).toHaveBeenLastCalledWith(false);
  });

  it("a stale saved run has its cook alerts cancelled", async () => {
    loadCookRun.mockResolvedValue({ ...saved([ready]), at: Date.now() - 13 * 3600 * 1000 });
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
    expect(cancelAllTimerAlerts).toHaveBeenCalledWith("cook:");
  });

  it("starting a run cancels cook alerts first", async () => {
    const { screen } = open();
    await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
    cancelAllTimerAlerts.mockClear();
    fireEvent.press(screen.getByText("מתחילים לבשל"));
    expect(cancelAllTimerAlerts).toHaveBeenCalledWith("cook:");
  });

  it("in the plan phase the close button just goes back", async () => {
    const { screen, navigation } = open();
    await waitFor(() => expect(screen.getByText("מתחילים לבשל")).toBeTruthy());
    fireEvent.press(screen.getByLabelText("יציאה מהבישול"));
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
});
