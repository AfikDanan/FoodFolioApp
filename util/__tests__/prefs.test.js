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
