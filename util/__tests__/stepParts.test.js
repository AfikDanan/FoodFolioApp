import {
  parseStepGroups,
  parseSteps,
  stepHeading,
  stepsToObject,
  stepsToText,
  textToSteps,
} from "../recipeUtils";
import { toDraft } from "../importRecipe";
import { annotateStep, stepIngredientsFor, stepStages } from "../stepQuantities";
import { buildTracks } from "../cookSession";
import { recipeData, recipesToHtml, recipesToText } from "../recipeBook";
import { normalizeRecipe } from "../recipeUtils";

// Cream in the filling and in the ganache, and an assembly part with no ingredients of its own.
const ingredients = [
  { name: "שמנת מתוקה", quantity: 250, unit: 'מ"ל', group: "לקרם" },
  { name: "נס קפה", quantity: 1, unit: "כף", group: "לטבילה" },
  { name: "שוקולד", quantity: 1, unit: "חבילה", group: "לגנאש" },
  { name: "שמנת מתוקה", quantity: 200, unit: 'מ"ל', group: "לגנאש" },
];
const steps = [
  "מקציפים את השמנת המתוקה.",
  "מערבבים נס קפה ומים.",
  "מסדרים שכבות עם הקרם ומקפיאים 30 דקות לפני הגנאש.",
  "ממיסים שוקולד עם השמנת המתוקה.",
  "שופכים על העוגה.",
];
const groups = ["לקרם", "לטבילה", "להרכבה", "לגנאש", "לגנאש"];
const stored = JSON.stringify(stepsToObject(steps, groups));
const row = { id: 1, title: "עוגה", servings: 8, ingredients: JSON.stringify(ingredients), instructions: stored };

describe("steps in parts", () => {
  it("are stored with their part, and steps without parts are stored as before", () => {
    expect(parseSteps(stored)).toEqual(steps);
    expect(parseStepGroups(stored)).toEqual(groups);
    expect(stepsToObject(["א", "ב"])).toEqual({ 1: "א", 2: "ב" });
    expect(stepsToObject(["א", "ב"], [null, null])).toEqual({ 1: "א", 2: "ב" });
    expect(parseStepGroups('{"1":"א","2":"ב"}')).toEqual([null, null]);
    expect(parseSteps("לערבב\nלאפות")).toEqual(["לערבב", "לאפות"]); // the oldest rows are plain text
  });

  it("show the heading once, where the part starts", () => {
    expect(steps.map((_, i) => stepHeading(groups, i))).toEqual(["לקרם", "לטבילה", "להרכבה", "לגנאש", null]);
    expect(stepHeading([], 0)).toBeNull();
    expect(stepHeading(undefined, 0)).toBeNull();
  });

  it("come from the import, also from a server that does not send them", () => {
    const raw = { title: "עוגה", ingredients, steps };
    expect(toDraft({ ...raw, step_groups: groups }).stepGroups).toEqual(groups);
    expect(toDraft({ ...raw, step_groups: [] }).stepGroups).toEqual([null, null, null, null, null]);
    expect(toDraft(raw).stepGroups).toEqual([null, null, null, null, null]);
    expect(toDraft({ title: "עוגה", ingredients, instructions: stored }).stepGroups).toEqual(groups);
  });

  it("give each step the amount of its own part", () => {
    const stages = stepStages(steps, ingredients, groups);
    // The assembly step names the cream and the ganache, but belongs to neither.
    expect(stages).toEqual(["לקרם", "לטבילה", null, "לגנאש", "לגנאש"]);
    const pills = (i) =>
      annotateStep(steps[i], stepIngredientsFor(ingredients), stages[i]).filter((p) => p.qty).map((p) => p.qty);
    expect(pills(0)).toEqual(['250 מ"ל']);
    expect(pills(3)).toEqual(["1 חבילה", '200 מ"ל']);
  });

  it("find an ingredient whose ו is doubled after ה, and not another one in its place", () => {
    const sugars = stepIngredientsFor([
      { name: "סוכר", quantity: 3, unit: "כף" },
      { name: "סוכר וניל", quantity: 2, unit: "חבילה" },
    ]);
    expect(annotateStep("מוסיפים את סוכר הווניל והסוכר.", sugars)).toEqual([
      "מוסיפים את סוכר הווניל",
      { qty: "2 חבילות" },
      " והסוכר",
      { qty: "3 כפות" },
      ".",
    ]);
  });

  it("match an ingredient part that is worded a little differently, else read the steps", () => {
    expect(stepStages(["א", "ב"], ingredients, ["קרם", "גנאש"])).toEqual(["לקרם", "לגנאש"]);
    expect(stepStages(["מכינים את הקרם", "ב"], ingredients, ["שלב ראשון", "שלב שני"])).toEqual(["לקרם", "לקרם"]);
  });

  it("reach cooking several recipes together", () => {
    const [track] = buildTracks([{ r: normalizeRecipe(row), factor: 1 }]);
    expect(track.steps.map((s) => s.part)).toEqual(groups);
    expect(track.stages[3]).toBe("לגנאש");
  });

  it("are kept in shared text and PDF", () => {
    expect(recipesToText([row])).toContain("לגנאש:\n4. ממיסים");
    expect(recipeData(row).step_groups).toEqual(groups);
    expect(recipesToHtml([row]).match(/class="step-part"/g)).toHaveLength(4);
    const plain = { ...row, instructions: JSON.stringify(stepsToObject(steps)) };
    expect(recipeData(plain)).not.toHaveProperty("step_groups");
    expect(recipesToHtml([plain])).not.toContain('class="step-part"');
  });
});

describe("editing steps in parts", () => {
  it("round-trips, with the headings as lines ending with a colon", () => {
    const text = stepsToText(stored);
    expect(text.split("\n").slice(0, 3)).toEqual(["לקרם:", steps[0], "לטבילה:"]);
    expect(textToSteps(text, steps)).toEqual({ steps, groups });
    const long = "ל".repeat(40); // the longest part name the server sends
    expect(textToSteps(stepsToText(stepsToObject(["א"], [long])), ["א"])).toEqual({ steps: ["א"], groups: [long] });
  });

  it("never turns a step the recipe already had into a heading", () => {
    const old = ["מערבבים בקערה:", "קמח וסוכר", "אופים"];
    expect(textToSteps(stepsToText(stepsToObject(old)), old)).toEqual({ steps: old, groups: [null, null, null] });
  });

  it("keeps a heading with nothing under it, and a long line, as steps", () => {
    const long = "מערבבים יחד בקערה גדולה ועמוקה את כל החומרים היבשים הבאים:";
    expect(textToSteps(`לבצק:\nלשים\n${long}\nקמח\nלציפוי:`)).toEqual({
      steps: ["לשים", long, "קמח", "לציפוי:"],
      groups: ["לבצק", "לבצק", "לבצק", "לבצק"],
    });
    expect(textToSteps("")).toEqual({ steps: [], groups: [] });
  });
});

describe("stepNumber", () => {
  const { stepNumber } = require("../recipeUtils");
  it("counts straight through when there are no parts", () => {
    expect([0, 1, 2].map((i) => stepNumber([null, null, null], i))).toEqual([1, 2, 3]);
    expect(stepNumber([], 4)).toBe(5);
  });
  it("starts again at 1 in each part", () => {
    const g = ["לקרם", "לקרם", "להרכבה", "להרכבה", "להרכבה", "לגנאש"];
    expect(g.map((_, i) => stepNumber(g, i))).toEqual([1, 2, 1, 2, 3, 1]);
  });
});
