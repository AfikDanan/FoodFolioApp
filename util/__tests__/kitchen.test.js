import { DEFAULT_KITCHEN, dishOvenUnits, stepResource, stepTemp, tempsFit } from "../kitchen";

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
