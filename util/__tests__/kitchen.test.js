import {
  DEFAULT_KITCHEN,
  dishOvenUnits,
  finishDate,
  planStart,
  serveBuffer,
  shiftTime,
  stepResource,
  stepTemp,
  tempsFit,
} from "../kitchen";

describe("what a step uses in the kitchen", () => {
  it("finds the oven and the stove", () => {
    expect(stepResource("מכניסים לתנור ל־40 דקות")).toBe("oven");
    expect(stepResource("צולים את העוף 50 דקות")).toBe("oven");
    expect(stepResource("אופים 30 דקות עד הזהבה")).toBe("oven");
    expect(stepResource("מבשלים בסיר על אש נמוכה 30 דקות")).toBe("stove");
    expect(stepResource("מטגנים את הבצל במחבת")).toBe("stove");
    expect(stepResource("מרתיחים מים")).toBe("stove");
  });

  it("does not count warming the oven or work on the counter", () => {
    expect(stepResource("מחממים תנור ל־180 מעלות")).toBe(null);
    expect(stepResource("קוצצים את הבצל")).toBe(null);
    expect(stepResource("חותכים תפוחי אדמה ומסדרים בתבנית עם העוף.")).toBe(null);
  });

  it("reads the oven temperature", () => {
    expect(stepTemp("אופים ב־170 מעלות 35 דקות")).toBe(170);
    expect(stepTemp("בתנור 200° כשעה")).toBe(200);
    expect(stepTemp("צולים בחום של 220 מעלות")).toBe(220);
    expect(stepTemp("מבשלים 20 דקות")).toBe(null);
  });

  it("tells a large dish from a regular one", () => {
    expect(dishOvenUnits(["אופים בתבנית גדולה"], 1)).toBe(2);
    expect(dishOvenUnits(["מסדרים על מגש התנור ואופים"], 1)).toBe(2);
    expect(dishOvenUnits(["אופים 30 דקות"], 2)).toBe(2);
    expect(dishOvenUnits(["אופים 30 דקות"], 1)).toBe(1);
  });

  it("shares the oven only at close temperatures", () => {
    expect(tempsFit(170, 180)).toBe(true);
    expect(tempsFit(170, 185)).toBe(true);
    expect(tempsFit(170, 200)).toBe(false);
    expect(tempsFit(null, 200)).toBe(true);
  });

  it("has sensible defaults", () => {
    expect(DEFAULT_KITCHEN).toEqual({ ovenSlots: 2, burners: 4 });
  });
});

describe("finishing by a set time", () => {
  const now = new Date(2026, 11, 11, 9, 0);

  it("works back from the finish time with a serving buffer", () => {
    const r = planStart({ totalMin: 180, finishAt: new Date(2026, 11, 11, 18, 0), now });
    expect(r.bufferMin).toBe(18);
    expect(r.startAt).toEqual(new Date(2026, 11, 11, 14, 42));
    expect(r.late).toBe(false);
  });

  it("says when it is too late, and when it would be ready if started now", () => {
    const r = planStart({ totalMin: 180, finishAt: new Date(2026, 11, 11, 11, 0), now });
    expect(r.late).toBe(true);
    expect(r.readyIfNow).toEqual(new Date(2026, 11, 11, 12, 18));
  });

  it("keeps the buffer between 10 and 30 minutes", () => {
    expect(serveBuffer(40)).toBe(10);
    expect(serveBuffer(180)).toBe(18);
    expect(serveBuffer(600)).toBe(30);
  });

  it("handles a finish time after midnight", () => {
    const r = planStart({ totalMin: 180, finishAt: finishDate(new Date(2026, 11, 12), "00:30"), now });
    expect(r.startAt).toEqual(new Date(2026, 11, 11, 21, 12));
  });

  it("takes a time after midnight, picked in the evening, as the coming night", () => {
    const evening = new Date(2026, 11, 11, 22, 0);
    expect(finishDate(evening, "00:30", evening)).toEqual(new Date(2026, 11, 12, 0, 30));
    // a little late is late, not tomorrow
    expect(finishDate(evening, "20:00", evening)).toEqual(new Date(2026, 11, 11, 20, 0));
    // another day is left as it was picked
    expect(finishDate(new Date(2026, 11, 13), "00:30", evening)).toEqual(new Date(2026, 11, 13, 0, 30));
  });

  it("moves a clock time in steps and wraps around midnight", () => {
    expect(shiftTime("23:45", 15)).toBe("00:00");
    expect(shiftTime("00:00", -15)).toBe("23:45");
    expect(shiftTime("18:00", 30)).toBe("18:30");
    expect(finishDate(new Date(2026, 11, 11, 15, 20), "18:30")).toEqual(new Date(2026, 11, 11, 18, 30));
  });
});
