import React from "react";
import { Animated } from "react-native";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import HomeScreen from "../HomeScreen";
import { fetchAllRecipesWithCategories } from "../../util/database";
import { removeJob, retryJob } from "../../util/importQueue";

const row = (id, title) => ({
  id, title, servings: 4, totalTime: "30 דקות", categoryNames: "עיקריות", ingredients: "[]",
  instructions: JSON.stringify({ 1: "מבשלים." }), tags: "[]", est_idx: "[]",
});
const job = (id, url, status, extra = {}) => ({ id, url, text: null, status, error: null, attempts: 0, created_at: id, ...extra });
const TIKTOK = "https://www.tiktok.com/@cook/video/7311000000000000000000000000000";

let mockJobs = [];
let mockListener = null;
const setJobs = (jobs) => {
  mockJobs = jobs;
  act(() => mockListener?.(jobs));
};

jest.mock("../../util/database", () => ({ fetchAllRecipesWithCategories: jest.fn(async () => []) }));
jest.mock("../../util/importQueue", () => ({
  listJobs: jest.fn(async () => mockJobs),
  subscribe: jest.fn((l) => {
    mockListener = l;
    return () => (mockListener = null);
  }),
  retryJob: jest.fn(async () => {}),
  removeJob: jest.fn(async () => {}),
}));
jest.mock("../../util/planStore", () => ({
  loadCookRun: jest.fn(async () => null),
  loadPlannedCook: jest.fn(async () => null),
  savePlannedCook: jest.fn(async () => {}),
}));
jest.mock("../../util/reminders", () => ({ cancelCookReminder: jest.fn(async () => {}) }));
jest.mock("@react-navigation/native", () => {
  const React = require("react");
  return { useFocusEffect: (cb) => React.useEffect(cb, []), useIsFocused: () => true };
});
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));

const open = (route) => {
  const navigation = { navigate: jest.fn() };
  const screen = render(<HomeScreen navigation={navigation} route={route} />);
  return { navigation, screen };
};

// animations finish at once, so a sheet is gone as soon as it is closed
const instant = () => ({ start: (cb) => cb?.({ finished: true }), stop: jest.fn() });
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Animated, "timing").mockImplementation(instant);
  jest.spyOn(Animated, "spring").mockImplementation(instant);
  retryJob.mockResolvedValue();
  removeJob.mockResolvedValue();
  mockJobs = [];
  fetchAllRecipesWithCategories.mockResolvedValue([row(1, "פשטידה"), row(2, "קציצות")]);
});

it("shows a row for a link being imported, above the recipes", async () => {
  mockJobs = [job(1, TIKTOK, "running")];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("מייבאים מטיקטוק…")).toBeTruthy());
  expect(screen.getByText("בדרך כלל עד חצי דקה")).toBeTruthy();
  expect(screen.getByText("נוספו לאחרונה")).toBeTruthy();
  expect(screen.getAllByText("פשטידה").length).toBeGreaterThan(0);
});

it("words the importing row by where the link comes from", async () => {
  mockJobs = [job(2, "https://www.instagram.com/p/x/", "pending"), job(1, "https://example.com/cake", "pending")];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("מייבאים מאינסטגרם…")).toBeTruthy());
  expect(screen.getByText("מייבאים מהקישור…")).toBeTruthy();
});

it("shows the section with only a job when there are no recipes yet", async () => {
  fetchAllRecipesWithCategories.mockResolvedValue([]);
  mockJobs = [job(1, TIKTOK, "pending")];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("מייבאים מטיקטוק…")).toBeTruthy());
  expect(screen.getByText("נוספו לאחרונה")).toBeTruthy();
  expect(screen.queryByText("עדיין אין מתכונים. מוסיפים את הראשון ומתחילים לבשל.")).toBeNull();
});

it("a job that finishes disappears and the recipes are reloaded", async () => {
  mockJobs = [job(1, TIKTOK, "running")];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("מייבאים מטיקטוק…")).toBeTruthy());
  const calls = fetchAllRecipesWithCategories.mock.calls.length;
  fetchAllRecipesWithCategories.mockResolvedValue([row(3, "מג׳דרה"), row(1, "פשטידה")]);
  setJobs([]);
  await waitFor(() => expect(screen.queryByText("מייבאים מטיקטוק…")).toBeNull());
  await waitFor(() => expect(fetchAllRecipesWithCategories.mock.calls.length).toBeGreaterThan(calls));
  await waitFor(() => expect(screen.getAllByText("מג׳דרה").length).toBeGreaterThan(0));
});

it("never shows a failed import on Home, and still shows the importing one and the recipes", async () => {
  mockJobs = [job(2, TIKTOK, "running"), job(1, "https://example.com/cake", "failed", { error: "no-recipe" })];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("מייבאים מטיקטוק…")).toBeTruthy());
  expect(screen.queryByText("לא נשמר")).toBeNull();
  expect(screen.queryByText("הקישו לפרטים")).toBeNull();
  expect(screen.queryByText("לא הצלחנו לשמור את המתכון")).toBeNull();
  expect(screen.getAllByText("פשטידה").length).toBeGreaterThan(0);
});

it("a failed import alone adds no row; with no recipes Home shows the empty state", async () => {
  fetchAllRecipesWithCategories.mockResolvedValue([]);
  mockJobs = [job(1, TIKTOK, "failed", { error: "network" })];
  const { screen } = open();
  await waitFor(() => expect(screen.getByText("עדיין אין מתכונים. מוסיפים את הראשון ומתחילים לבשל.")).toBeTruthy());
  expect(screen.queryByText("לא נשמר")).toBeNull();
});

it("a failed import leaves the recipe list alone", async () => {
  mockJobs = [job(1, TIKTOK, "failed", { error: "network" })];
  const { screen } = open();
  await waitFor(() => expect(screen.getAllByText("פשטידה").length).toBeGreaterThan(0));
  expect(screen.queryByText("לא נשמר")).toBeNull();
  expect(screen.queryByText(/מייבאים/)).toBeNull();
});

describe("the failure notification", () => {
  const openFromNotification = async (extra) => {
    mockJobs = [job(1, TIKTOK, "failed", { error: "network", text: "הכיתוב", ...extra })];
    const view = open({ params: { importJob: 1, at: 5 } });
    await waitFor(() => expect(view.screen.getByText("לא הצלחנו לשמור את המתכון")).toBeTruthy());
    return view;
  };

  it("opens the sheet over Home with the reason and the link", async () => {
    const { screen } = await openFromNotification();
    expect(screen.getByText("בדקו את החיבור לאינטרנט ונסו שוב.")).toBeTruthy();
    expect(screen.getByText(TIKTOK)).toBeTruthy();
    expect(screen.getByText("נסו שוב")).toBeTruthy();
    expect(screen.getByText("הוספה ידנית")).toBeTruthy();
    expect(screen.getByText("הסרה")).toBeTruthy();
    expect(screen.queryByText("לא נשמר")).toBeNull();
  });

  it("נסו שוב retries the job and closes the sheet", async () => {
    const { screen } = await openFromNotification();
    fireEvent.press(screen.getByText("נסו שוב"));
    expect(retryJob).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByText("לא הצלחנו לשמור את המתכון")).toBeNull());
  });

  it("הסרה removes the job", async () => {
    const { screen } = await openFromNotification();
    fireEvent.press(screen.getByText("הסרה"));
    expect(removeJob).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByText("לא הצלחנו לשמור את המתכון")).toBeNull());
  });

  it("הוספה ידנית opens Add Recipe with the link and text only after the sheet has closed, and drops the job", async () => {
    const { screen, navigation } = await openFromNotification();
    const pending = [];
    Animated.timing.mockImplementation(() => ({ start: (cb) => cb && pending.push(cb), stop: jest.fn() })); // the fade-out is now in progress
    fireEvent.press(screen.getByText("הוספה ידנית"));
    expect(screen.getByText("לא הצלחנו לשמור את המתכון")).toBeTruthy();
    expect(navigation.navigate).not.toHaveBeenCalled(); // not while the sheet is still on screen
    act(() => pending.forEach((cb) => cb({ finished: true })));
    expect(screen.queryByText("לא הצלחנו לשמור את המתכון")).toBeNull();
    expect(navigation.navigate).toHaveBeenCalledWith("AddRecipe", { start: "link", prefill: { url: TIKTOK, text: "הכיתוב" }, at: expect.any(Number) });
    expect(removeJob).toHaveBeenCalledWith(1);
  });

  it("shows the no-recipe wording", async () => {
    mockJobs = [job(1, TIKTOK, "failed", { error: "no-recipe" })];
    const { screen } = open({ params: { importJob: 1, at: 5 } });
    await waitFor(() => expect(screen.getByText("אפשר לנסות שוב, או להזין את המתכון ידנית.")).toBeTruthy());
  });

  it("does not open a sheet for a job that is gone (for example deleted after 7 days)", async () => {
    const { screen } = open({ params: { importJob: 99, at: 6 } });
    await waitFor(() => expect(screen.getAllByText("פשטידה").length).toBeGreaterThan(0));
    expect(screen.queryByText("לא הצלחנו לשמור את המתכון")).toBeNull();
  });
});
