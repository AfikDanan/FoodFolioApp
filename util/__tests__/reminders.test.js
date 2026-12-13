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
  AndroidImportance: { DEFAULT: 3 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(async () => null),
  scheduleNotificationAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
}));

const N = require("expo-notifications");
const { reminderTime, scheduleCookReminder, cancelCookReminder, sessionStartAt } = require("../reminders");

const now = new Date(2026, 11, 11, 12, 0);
const startAt = new Date(2026, 11, 11, 17, 0);
const on = { reminder: { on: true, lead: 15 } };

// Models the OS: scheduling with an existing identifier replaces it.
let scheduled;
beforeEach(async () => {
  scheduled = new Map();
  jest.clearAllMocks();
  N.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
  N.scheduleNotificationAsync.mockImplementation(async ({ identifier, ...rest }) => {
    await Promise.resolve();
    scheduled.set(identifier, rest);
    return identifier;
  });
  N.cancelScheduledNotificationAsync.mockImplementation(async (id) => { scheduled.delete(id); });
});

describe("reminderTime", () => {
  it("is the start minus the lead", () => {
    expect(reminderTime({ startAt, lead: 15, now })).toEqual(new Date(2026, 11, 11, 16, 45));
    expect(reminderTime({ startAt, lead: 0, now })).toEqual(startAt);
  });
  it("is null when that moment has passed", () => {
    expect(reminderTime({ startAt, lead: 15, now: new Date(2026, 11, 11, 16, 50) })).toBeNull();
    expect(reminderTime({ startAt, lead: 0, now: startAt })).toBeNull();
  });
});

describe("scheduleCookReminder", () => {
  const args = { startAt, finishBy: "19:00", count: 3, prefs: on, now };

  it("schedules a date trigger and keeps the id", async () => {
    const id = await scheduleCookReminder(args);
    expect(id).toBe("cook-reminder-day");
    const call = N.scheduleNotificationAsync.mock.calls[0][0];
    expect(call.trigger.type).toBe("date");
    expect(call.trigger.date).toEqual(new Date(2026, 11, 11, 16, 45));
    expect(call.content.title).toBe("בעוד 15 דק׳ מתחילים לבשל");
  });
  it("cancels the previous reminder before a new one", async () => {
    await scheduleCookReminder(args);
    await scheduleCookReminder(args);
    expect(N.cancelScheduledNotificationAsync).toHaveBeenCalledWith("cook-reminder-day");
    expect(scheduled.size).toBe(1);
  });
  it("two concurrent schedules leave exactly one notification for the kind", async () => {
    await Promise.all([scheduleCookReminder(args), scheduleCookReminder(args)]);
    expect([...scheduled.keys()]).toEqual(["cook-reminder-day"]);
    await cancelCookReminder();
    expect(scheduled.size).toBe(0);
  });
  it("keeps the day and quick reminders apart", async () => {
    await scheduleCookReminder(args);
    await scheduleCookReminder({ ...args, kind: "quick" });
    expect([...scheduled.keys()].sort()).toEqual(["cook-reminder-day", "cook-reminder-quick"]);
    await cancelCookReminder("quick");
    expect([...scheduled.keys()]).toEqual(["cook-reminder-day"]);
    await scheduleCookReminder({ ...args, kind: "quick" });
    await cancelCookReminder(); // day only
    expect([...scheduled.keys()]).toEqual(["cook-reminder-quick"]);
  });
  it("says one recipe in the singular", async () => {
    await scheduleCookReminder({ ...args, count: 1 });
    expect(scheduled.get("cook-reminder-day").content.body).toContain("(מתכון אחד)");
    await scheduleCookReminder({ ...args, count: 2 });
    expect(scheduled.get("cook-reminder-day").content.body).toContain("(2 מתכונים)");
  });
  it("schedules nothing when off, but cancels the old one", async () => {
    await scheduleCookReminder(args);
    const r = await scheduleCookReminder({ ...args, prefs: { reminder: { on: false, lead: 15 } } });
    expect(r).toBeNull();
    expect(scheduled.size).toBe(0);
    expect(N.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  });
  it("returns null when the time has passed", async () => {
    expect(await scheduleCookReminder({ ...args, now: new Date(2026, 11, 11, 16, 59) })).toBeNull();
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
  it("returns null when permission is denied", async () => {
    N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    N.requestPermissionsAsync.mockResolvedValue({ granted: false });
    expect(await scheduleCookReminder(args)).toBeNull();
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
  });
  it("asks for permission when undetermined", async () => {
    N.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    N.requestPermissionsAsync.mockResolvedValue({ granted: true });
    expect(await scheduleCookReminder(args)).toBe("cook-reminder-day");
  });
  it("never throws when the native call fails", async () => {
    N.scheduleNotificationAsync.mockRejectedValue(new Error("boom"));
    expect(await scheduleCookReminder(args)).toBeNull();
  });
  it("uses the start-now copy at lead 0", async () => {
    await scheduleCookReminder({ ...args, prefs: { reminder: { on: true, lead: 0 } } });
    const { content } = N.scheduleNotificationAsync.mock.calls[0][0];
    expect(content.title).toBe("מתחילים לבשל");
    expect(content.body).toContain("19:00");
  });
});

describe("cancelCookReminder", () => {
  it("cancels by the fixed identifier", async () => {
    await scheduleCookReminder({ startAt, finishBy: "19:00", count: 1, prefs: on, now });
    await cancelCookReminder();
    expect(scheduled.size).toBe(0);
  });
});

describe("sessionStartAt", () => {
  it("is null without a finish time", () => {
    expect(sessionStartAt({ date: "2026-12-11", finishBy: null, picks: { 1: 1 }, people: 2 }, [], undefined, now)).toBeNull();
  });
});

describe("sessionStartAt with prep first", () => {
  const { SEED_RECIPES } = require("../devSeed");
  const { normalizeRecipe, stepsToObject } = require("../recipeUtils");
  const { buildPrepList } = require("../prepList");
  const { buildTracks } = require("../cookSession");
  const [, , minutes, servings, tags, , ingredients, steps] = SEED_RECIPES.find((r) => r[0] === "עוף בתנור עם לימון ותפוחי אדמה");
  const chicken = normalizeRecipe({
    id: 1, title: "עוף", servings, totalTime: `${minutes} דקות`, categoryNames: "", tags: JSON.stringify(tags),
    ingredients: JSON.stringify(ingredients), instructions: JSON.stringify(stepsToObject(steps)), est_idx: "[]",
  });
  const session = { date: "2026-12-12", finishBy: "20:00", picks: { 1: 1 }, people: servings };
  it("moves the start earlier with prep first, and not with it off", () => {
    const off = sessionStartAt(session, [chicken], undefined, now, false);
    const on = sessionStartAt(session, [chicken], undefined, now, true);
    const prepMin = buildPrepList(buildTracks([{ r: chicken, factor: 1 }])).minutes;
    expect(prepMin).toBeGreaterThan(0);
    expect(on.getTime()).toBeLessThan(off.getTime());
    expect(sessionStartAt(session, [chicken], undefined, now)).toEqual(off);
  });
});

describe("syncDayReminder", () => {
  const { syncDayReminder } = require("../reminders");
  const recipes = [{ id: 1, servings: 4, steps: ["קוצצים בצל.", "מבשלים 30 דקות."], time: 40, cat: [], tags: [] }];
  const session = { date: "2026-12-11", finishBy: "20:00", picks: { 1: 2 }, people: 4 };

  it("schedules the day reminder for a saved session", async () => {
    const at = await syncDayReminder({ session, recipes, prefs: on, now });
    expect(at).toBeInstanceOf(Date);
    expect(scheduled.has("cook-reminder-day")).toBe(true);
  });
  it("cooking now cancels the day reminder and schedules nothing", async () => {
    await syncDayReminder({ session, recipes, prefs: on, now });
    N.scheduleNotificationAsync.mockClear();
    const at = await syncDayReminder({ session, recipes, prefs: on, now, cookingNow: true });
    expect(at).toBeNull();
    expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(scheduled.size).toBe(0);
  });
});

describe("syncPlannedReminder", () => {
  const { syncPlannedReminder } = require("../reminders");
  const recipe = { id: 1, title: "פשטידה", servings: 4, steps: ["מבשלים 30 דקות."], row: {} };
  const prefs = { reminder: { on: true, lead: 15 }, kitchen: { ovenSlots: 2, burners: 4 } };
  const planned = { date: "2026-12-12", finishBy: "19:00", items: [{ id: 1, servings: 4 }] };

  it("schedules the quick reminder before the start", async () => {
    const at = await syncPlannedReminder({ planned, recipes: [recipe], prefs, now });
    expect(at).toBeInstanceOf(Date);
    expect(at.getTime()).toBeLessThan(new Date(2026, 11, 12, 19, 0).getTime());
    expect(scheduled.has("cook-reminder-quick")).toBe(true);
  });
  it("cancels it when there is no finish time", async () => {
    await syncPlannedReminder({ planned, recipes: [recipe], prefs, now });
    expect(await syncPlannedReminder({ planned: { ...planned, finishBy: null }, recipes: [recipe], prefs, now })).toBeNull();
    expect(scheduled.has("cook-reminder-quick")).toBe(false);
  });
});
