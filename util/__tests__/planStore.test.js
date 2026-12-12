jest.mock("../database", () => ({
  fetchMealPlan: jest.fn(),
  replaceMealPlan: jest.fn(),
  getMeta: jest.fn(),
  setMeta: jest.fn(),
}));

import { getMeta, setMeta } from "../database";
import { normalizeCookSession, loadPlannedCook, savePlannedCook } from "../planStore";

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

describe("planned cook", () => {
  const now = new Date(2026, 11, 12, 15, 0);
  const planned = { date: "2026-12-13", finishBy: "19:00", items: [{ id: 1, servings: 4 }, { id: 2, servings: 6 }], at: 5 };

  it("round-trips through the meta store", async () => {
    await savePlannedCook(planned);
    expect(setMeta).toHaveBeenLastCalledWith("planned_cook", JSON.stringify(planned));
    getMeta.mockResolvedValueOnce(JSON.stringify(planned));
    expect(await loadPlannedCook(now)).toEqual(planned);
  });
  it("keeps today, and a missing or invalid finish time becomes null", async () => {
    getMeta.mockResolvedValueOnce(JSON.stringify({ ...planned, date: "2026-12-12", finishBy: "9pm" }));
    expect(await loadPlannedCook(now)).toEqual({ ...planned, date: "2026-12-12", finishBy: null });
  });
  it("saving null clears it", async () => {
    await savePlannedCook(null);
    expect(setMeta).toHaveBeenLastCalledWith("planned_cook", "");
    getMeta.mockResolvedValueOnce("");
    expect(await loadPlannedCook(now)).toBeNull();
  });
  it("is null for bad JSON, a past date, no items or nothing stored", async () => {
    getMeta.mockResolvedValueOnce("{not json");
    expect(await loadPlannedCook(now)).toBeNull();
    getMeta.mockResolvedValueOnce(JSON.stringify({ ...planned, date: "2026-12-11" }));
    expect(await loadPlannedCook(now)).toBeNull();
    getMeta.mockResolvedValueOnce(JSON.stringify({ ...planned, items: [] }));
    expect(await loadPlannedCook(now)).toBeNull();
    getMeta.mockResolvedValueOnce(JSON.stringify({ ...planned, date: "tomorrow" }));
    expect(await loadPlannedCook(now)).toBeNull();
    getMeta.mockResolvedValueOnce(null);
    expect(await loadPlannedCook(now)).toBeNull();
    getMeta.mockRejectedValueOnce(new Error("db"));
    expect(await loadPlannedCook(now)).toBeNull();
  });
});
