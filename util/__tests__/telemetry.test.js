import { Platform } from "react-native";

jest.mock("../database", () => ({ getMeta: jest.fn(), setMeta: jest.fn() }));
jest.mock("../prefs", () => ({ getPrefs: jest.fn(() => ({ telemetry: true, privacyConsent: { version: "1.0", at: "2026-12-13T10:00:00.000Z" } })) }));
jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: { version: "9.9.9" } } }));

const db = require("../database");
const prefs = require("../prefs");
const t = require("../telemetry");

const bodies = () => global.fetch.mock.calls.map((c) => JSON.parse(c[1].body));
const sent = () => bodies().flatMap((b) => b.batch);

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  prefs.getPrefs.mockReturnValue({ telemetry: true, privacyConsent: { version: "1.0", at: "2026-12-13T10:00:00.000Z" } });
  global.fetch = jest.fn(async () => ({ ok: true, status: 200 }));
  let stored = null;
  db.getMeta.mockImplementation(async () => stored);
  db.setMeta.mockImplementation(async (k, v) => {
    stored = v;
  });
  t.__setTestConfig({ key: "phc_test", platform: "android", force: true });
});
afterEach(() => {
  t.__setTestConfig({});
  jest.useRealTimers();
});

describe("consent gate", () => {
  it("queues and sends nothing before the privacy policy is approved, then app_installed after", async () => {
    prefs.getPrefs.mockReturnValue({ telemetry: true, privacyConsent: null });
    await t.initTelemetry();
    t.track("feature_used", { feature: "x" });
    await t.flush();
    expect(global.fetch).not.toHaveBeenCalled();
    expect(db.setMeta).not.toHaveBeenCalled();

    prefs.getPrefs.mockReturnValue({ telemetry: true, privacyConsent: { version: "1.0", at: "2026-12-13T10:00:00.000Z" } });
    await t.initTelemetry();
    await t.flush();
    expect(sent().map((e) => e.event)).toEqual(["app_installed", "app_opened"]);
  });
  it("an older approved version does not count", async () => {
    prefs.getPrefs.mockReturnValue({ telemetry: true, privacyConsent: { version: "0.9", at: "2026-01-01T00:00:00.000Z" } });
    await t.initTelemetry();
    await t.flush();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("disabled", () => {
  it("does nothing without a key", async () => {
    t.__setTestConfig({ key: "", platform: "android", force: true });
    await t.initTelemetry();
    t.track("feature_used", { feature: "x" });
    await t.flush();
    expect(db.setMeta).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("does nothing on web", async () => {
    t.__setTestConfig({ key: "k", platform: "web", force: true });
    await t.initTelemetry();
    await t.flush();
    expect(db.setMeta).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("does nothing under jest unless forced", async () => {
    t.__setTestConfig({ key: "k", platform: "android" });
    await t.initTelemetry();
    expect(db.setMeta).not.toHaveBeenCalled();
  });
  it("does nothing when the person switched it off", async () => {
    prefs.getPrefs.mockReturnValue({ telemetry: false, privacyConsent: { version: "1.0", at: "2026-12-13T10:00:00.000Z" } });
    await t.initTelemetry();
    t.track("feature_used");
    await t.flush();
    expect(db.getMeta).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it("drops the queue when turned off", async () => {
    await t.initTelemetry();
    t.setTelemetryEnabled(false);
    await t.flush();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("identity", () => {
  it("creates the id once and fires app_installed only the first time", async () => {
    await t.initTelemetry();
    await t.flush();
    expect(db.setMeta).toHaveBeenCalledTimes(1);
    expect(db.setMeta.mock.calls[0][0]).toBe("telemetry_id");
    expect(sent().map((e) => e.event)).toEqual(["app_installed", "app_opened"]);

    t.__setTestConfig({ key: "phc_test", platform: "android", force: true });
    global.fetch.mockClear();
    await t.initTelemetry();
    await t.flush();
    expect(db.setMeta).toHaveBeenCalledTimes(1);
    expect(sent().map((e) => e.event)).toEqual(["app_opened"]);
    expect(sent()[0].distinct_id).toBe(db.setMeta.mock.calls[0][1]);
  });
});

describe("payload", () => {
  it("posts one batch with the anonymous properties", async () => {
    await t.initTelemetry();
    t.trackScreen("Home");
    await t.flush();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch.mock.calls[0][0]).toBe("https://eu.i.posthog.com/batch/");
    const body = bodies()[0];
    expect(body.api_key).toBe("phc_test");
    const ev = body.batch.find((e) => e.event === "screen_viewed");
    expect(ev.distinct_id).toBe(db.setMeta.mock.calls[0][1]);
    expect(ev.timestamp).toEqual(expect.any(String));
    expect(ev.properties).toMatchObject({
      $process_person_profile: false,
      $geoip_disable: true,
      $lib: "foodfolio-rn",
      app_version: "9.9.9",
      platform: "android",
      screen: "Home",
    });
    expect(typeof ev.properties.locale).toBe("string");
  });

  it("guards props: primitives only, short strings, no denied keys", async () => {
    await t.initTelemetry();
    t.track("feature_used", {
      feature: "ok",
      count: 3,
      flag: true,
      title: "Grandma's cake",
      name: "x",
      url: "https://a.b",
      text: "t",
      ingredients: "i",
      steps: "s",
      sourceUrl: "u",
      long: "x".repeat(41),
      obj: { a: 1 },
      list: [1],
      nothing: null,
    });
    await t.flush();
    const props = sent().find((e) => e.event === "feature_used").properties;
    expect(props).toMatchObject({ feature: "ok", count: 3, flag: true });
    for (const k of ["title", "name", "url", "text", "ingredients", "steps", "sourceUrl", "long", "obj", "list", "nothing"]) {
      expect(props).not.toHaveProperty(k);
    }
  });
});

describe("flushing", () => {
  it("flushes when the queue reaches 20 events", async () => {
    await t.initTelemetry(); // 2 events
    for (let i = 0; i < 17; i++) t.track("feature_used", { i });
    expect(global.fetch).not.toHaveBeenCalled();
    t.track("feature_used", { i: 17 });
    await Promise.resolve();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(bodies()[0].batch).toHaveLength(20);
  });

  it("keeps at most 100 events when sending fails", async () => {
    global.fetch = jest.fn(async () => {
      throw new Error("offline");
    });
    await t.initTelemetry();
    for (let i = 0; i < 150; i++) t.track("feature_used", { i });
    await t.flush();
    global.fetch = jest.fn(async () => ({ ok: true }));
    await t.flush();
    const events = sent();
    expect(events).toHaveLength(100);
    expect(events[99].properties.i).toBe(149); // newest kept, oldest dropped
  });

  it("never throws", async () => {
    db.getMeta.mockRejectedValue(new Error("db"));
    await expect(t.initTelemetry()).resolves.toBeUndefined();
    expect(() => t.track("x")).not.toThrow();
  });
});

it("Platform is mocked as a native platform", () => {
  expect(Platform.OS).not.toBe("web");
});
