import { normalizePrefs } from "../prefs";

jest.mock("../database", () => ({ getMeta: jest.fn(), setMeta: jest.fn() }));

describe("kitchen settings", () => {
  it("starts with a 2-slot oven and 4 burners", () => {
    expect(normalizePrefs(null).kitchen).toEqual({ ovenSlots: 2, burners: 4 });
  });
  it("keeps the numbers in range", () => {
    expect(normalizePrefs({ kitchen: { ovenSlots: 9, burners: 1 } }).kitchen).toEqual({ ovenSlots: 4, burners: 2 });
  });
  it("falls back to the defaults on junk", () => {
    expect(normalizePrefs({ kitchen: { ovenSlots: "x", burners: null } }).kitchen).toEqual({ ovenSlots: 2, burners: 4 });
    expect(normalizePrefs({ kitchen: 5 }).kitchen).toEqual({ ovenSlots: 2, burners: 4 });
  });
});

describe("reminder settings", () => {
  it("is on, 15 minutes before, by default", () => {
    expect(normalizePrefs(null).reminder).toEqual({ on: true, lead: 15 });
  });
  it("keeps the allowed leads and can be turned off", () => {
    expect(normalizePrefs({ reminder: { on: false, lead: 60 } }).reminder).toEqual({ on: false, lead: 60 });
    expect(normalizePrefs({ reminder: { lead: 0 } }).reminder).toEqual({ on: true, lead: 0 });
  });
  it("rejects a lead that is not on the list", () => {
    expect(normalizePrefs({ reminder: { lead: 7 } }).reminder.lead).toBe(15);
    expect(normalizePrefs({ reminder: 5 }).reminder).toEqual({ on: true, lead: 15 });
  });
});

describe("nutrition mode", () => {
  it("shows the line by default", () => {
    expect(normalizePrefs(null).nutritionMode).toBe("inline");
  });
  it("keeps button and rejects junk", () => {
    expect(normalizePrefs({ nutritionMode: "button" }).nutritionMode).toBe("button");
    expect(normalizePrefs({ nutritionMode: "x" }).nutritionMode).toBe("inline");
  });
});

describe("telemetry", () => {
  it("is on by default and only an explicit false turns it off", () => {
    expect(normalizePrefs(null).telemetry).toBe(true);
    expect(normalizePrefs({ telemetry: false }).telemetry).toBe(false);
    expect(normalizePrefs({ telemetry: "no" }).telemetry).toBe(true);
  });
});

describe("prepFirst", () => {
  it("is on by default", () => {
    expect(normalizePrefs(null).prepFirst).toBe(true);
    expect(normalizePrefs({}).prepFirst).toBe(true);
  });
  it("can be switched off and on", () => {
    expect(normalizePrefs({ prepFirst: false }).prepFirst).toBe(false);
    expect(normalizePrefs({ prepFirst: true }).prepFirst).toBe(true);
  });
  it("treats junk as the default", () => {
    expect(normalizePrefs({ prepFirst: "no" }).prepFirst).toBe(true);
  });
});
