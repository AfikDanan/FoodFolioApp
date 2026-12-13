import React from "react";
import { render, waitFor } from "@testing-library/react-native";
import CookTogetherScreen from "../CookTogetherScreen";
import { loadCookRun } from "../../util/planStore";
import { itemsSignature } from "../../util/cookItems";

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

const savedItems = [{ id: 1, servings: 6 }];
const ready = { i: 0, phase: "ready", endsAt: null, left: null, fromTimer: false, since: 0 };
const saved = () => ({
  origin: itemsSignature([{ id: 1, servings: 4 }]), // began from other params than the resume ones
  items: savedItems,
  signature: itemsSignature(savedItems),
  run: [ready],
  at: Date.now(),
});
const open = (params) => {
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), addListener: jest.fn(() => () => {}) };
  return render(<CookTogetherScreen navigation={navigation} route={{ params }} />);
};

beforeEach(() => loadCookRun.mockResolvedValue(saved()));

it("resume: true continues the fresh saved run whatever it began from", async () => {
  const screen = open({ dishes: savedItems, resume: true });
  await waitFor(() => expect(screen.getByText("מודרך")).toBeTruthy());
});

it("without resume, other dishes do not pick up the saved run", async () => {
  const screen = open({ dishes: [{ id: 1, servings: 2 }] });
  await waitFor(() => expect(screen.getAllByText(/מוכן ב־/).length).toBeGreaterThan(0));
  expect(screen.queryByText("מודרך")).toBeNull();
});

it("resume ignores a stale run", async () => {
  loadCookRun.mockResolvedValue({ ...saved(), at: Date.now() - 13 * 3600 * 1000 });
  const screen = open({ dishes: savedItems, resume: true });
  await waitFor(() => expect(screen.getAllByText(/מוכן ב־/).length).toBeGreaterThan(0));
  expect(screen.queryByText("מודרך")).toBeNull();
});

it("resume with no saved run opens the plan instead of crashing", async () => {
  loadCookRun.mockResolvedValue(null);
  const screen = open({ dishes: savedItems, resume: true });
  await waitFor(() => expect(screen.getAllByText(/מוכן ב־/).length).toBeGreaterThan(0));
  expect(screen.queryByText("לא הצלחנו לטעון את המתכונים")).toBeNull();
});
