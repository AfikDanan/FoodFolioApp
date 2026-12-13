jest.mock("../database", () => {
  const store = {};
  return {
    getMeta: jest.fn(async (k) => store[k] ?? null),
    setMeta: jest.fn(async (k, v) => { store[k] = v; }),
  };
});
jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo-notifications", () => ({
  SchedulableTriggerInputTypes: { DATE: "date" },
  AndroidImportance: { MAX: 5 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
}));

const N = require("expo-notifications");
const { Platform } = require("react-native");
const { scheduleTimerAlert, cancelTimerAlert, cancelAllTimerAlerts, _resetTimerAlerts, setCookingScreenActive, isCookingScreenActive, notificationBehavior } = require("../timerAlerts");

let n;
beforeEach(async () => {
  jest.clearAllMocks();
  await require("../database").setMeta("timer_alerts", "");
  _resetTimerAlerts();
  Platform.OS = "android";
  n = 0;
  N.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
  N.scheduleNotificationAsync.mockImplementation(async () => `id${++n}`);
});

const soon = () => Date.now() + 60000;

it("schedules a dated, sounding notification on the timers channel", async () => {
  const endAt = soon();
  const id = await scheduleTimerAlert({ key: "cook:0", endAt, title: "⏰ פשטידה", body: "הטיימר הסתיים" });
  expect(id).toBe("id1");
  expect(N.setNotificationChannelAsync).toHaveBeenCalledWith(
    "timers",
    expect.objectContaining({ importance: 5, sound: "default", vibrationPattern: expect.any(Array) })
  );
  expect(N.scheduleNotificationAsync).toHaveBeenCalledWith({
    content: expect.objectContaining({ title: "⏰ פשטידה", body: "הטיימר הסתיים", sound: "default", data: { kind: "timer", key: "cook:0" } }),
    trigger: { type: "date", date: new Date(endAt), channelId: "timers" },
  });
});

it("creates the channel once", async () => {
  await scheduleTimerAlert({ key: "a", endAt: soon(), title: "t", body: "b" });
  await scheduleTimerAlert({ key: "b", endAt: soon(), title: "t", body: "b" });
  expect(N.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
});

it("scheduling a key again replaces the old alert, unless the end time is the same", async () => {
  const endAt = soon();
  await scheduleTimerAlert({ key: "k", endAt, title: "t", body: "b" });
  await scheduleTimerAlert({ key: "k", endAt: endAt + 200, title: "t", body: "b" }); // same moment: kept
  expect(N.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  await scheduleTimerAlert({ key: "k", endAt: endAt + 60000, title: "t", body: "b" });
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith("id1");
  expect(N.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
});

it("cancels one alert, and all alerts under a prefix", async () => {
  await scheduleTimerAlert({ key: "cook:0", endAt: soon(), title: "t", body: "b" }); // id1
  await scheduleTimerAlert({ key: "cook:1", endAt: soon(), title: "t", body: "b" }); // id2
  await scheduleTimerAlert({ key: "single:3", endAt: soon(), title: "t", body: "b" }); // id3
  await cancelTimerAlert("cook:0");
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith("id1");
  N.cancelScheduledNotificationAsync.mockClear();
  await cancelAllTimerAlerts("cook:");
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith("id2");
  await cancelTimerAlert("nothing"); // unknown key: no-op
  expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledTimes(1);
});

it("skips silently on web, without permission, and for a time in the past", async () => {
  Platform.OS = "web";
  expect(await scheduleTimerAlert({ key: "w", endAt: soon(), title: "t", body: "b" })).toBeNull();
  Platform.OS = "android";
  N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
  expect(await scheduleTimerAlert({ key: "p", endAt: soon(), title: "t", body: "b" })).toBeNull();
  N.getPermissionsAsync.mockResolvedValue({ granted: true });
  expect(await scheduleTimerAlert({ key: "o", endAt: Date.now() - 5, title: "t", body: "b" })).toBeNull();
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it("asks for permission on first schedule", async () => {
  N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  N.requestPermissionsAsync.mockResolvedValue({ granted: true });
  expect(await scheduleTimerAlert({ key: "q", endAt: soon(), title: "t", body: "b" })).toBe("id1");
  expect(N.requestPermissionsAsync).toHaveBeenCalled();
});

it("a failing native call resolves to null instead of throwing", async () => {
  N.scheduleNotificationAsync.mockRejectedValueOnce(new Error("boom"));
  expect(await scheduleTimerAlert({ key: "x", endAt: soon(), title: "t", body: "b" })).toBeNull();
});

describe("notificationBehavior", () => {
  const timer = { request: { content: { data: { kind: "timer" } } } };
  const other = { request: { content: { data: { kind: "reminder" } } } };
  afterEach(() => setCookingScreenActive(false));

  it("tracks the cooking screen flag", () => {
    expect(isCookingScreenActive()).toBe(false);
    setCookingScreenActive(true);
    expect(isCookingScreenActive()).toBe(true);
  });
  it("timer: sound always, banner only off the cooking screen", () => {
    expect(notificationBehavior(timer)).toEqual({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false });
    setCookingScreenActive(true);
    expect(notificationBehavior(timer)).toEqual({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false });
  });
  it("other notifications show a banner without sound", () => {
    setCookingScreenActive(true);
    expect(notificationBehavior(other)).toEqual({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false });
  });
});

it("tells the cook once when notifications are off, and says nothing when they are on", async () => {
  const { warnIfSilent } = require("../timerAlerts");
  const N = require("expo-notifications");
  const toast = jest.fn();
  _resetTimerAlerts();
  N.getPermissionsAsync.mockResolvedValue({ granted: true });
  await warnIfSilent(toast);
  expect(toast).not.toHaveBeenCalled();
  N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
  await warnIfSilent(toast);
  await warnIfSilent(toast);
  expect(toast).toHaveBeenCalledTimes(1);
});
