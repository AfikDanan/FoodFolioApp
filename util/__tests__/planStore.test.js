jest.mock("../database", () => ({
  fetchMealPlan: jest.fn(),
  replaceMealPlan: jest.fn(),
  getMeta: jest.fn(),
  setMeta: jest.fn(),
}));

import { normalizeCookSession } from "../planStore";

const base = { date: "2026-12-12", days: 5, meals: ["ערב"], people: 2, picks: { 1: 3 }, slots: [], shopping: false };

describe("normalizeCookSession finishBy", () => {
  it("keeps a valid time", () => {
    expect(normalizeCookSession({ ...base, finishBy: "18:00" }).finishBy).toBe("18:00");
  });
  it("turns an invalid time or junk into null", () => {
    expect(normalizeCookSession({ ...base, finishBy: "25:00" }).finishBy).toBeNull();
    expect(normalizeCookSession({ ...base, finishBy: "soon" }).finishBy).toBeNull();
    expect(normalizeCookSession({ ...base, finishBy: 1800 }).finishBy).toBeNull();
  });
  it("gives an older session without finishBy null", () => {
    expect(normalizeCookSession(base).finishBy).toBeNull();
  });
});
