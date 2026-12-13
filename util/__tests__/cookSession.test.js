import {
  allDone,
  blockedBy,
  kitchenTotal,
  buildTracks,
  classifyStep,
  completeStep,
  currentTrack,
  minutesLeft,
  simulate,
  skipTimer,
  startRun,
  stepMinutes,
  tickRun,
  timerLeft,
  toggleTimer,
  upcoming,
  workBlocks,
} from "../cookSession";

const recipe = (id, title, time, steps) => ({ id, title, time, steps, servings: 4, row: { ingredients: "[]" } });

const chicken = recipe(1, "עוף בתנור עם תפוחי אדמה", 75, [
  "מחממים תנור ל־200 מעלות.",
  "חותכים תפוחי אדמה ומסדרים בתבנית עם העוף.",
  "צולים בתנור כשעה, עד שהעוף מזהיב.",
  "מוציאים ומגישים.",
]);
const soup = recipe(2, "מרק עדשים כתומות", 50, [
  "קוצצים בצל וגזר.",
  "מטגנים את הבצל 5 דקות.",
  "מוסיפים עדשים ומים ומבשלים על אש נמוכה 35 דקות.",
  "טוחנים את המרק ומתבלים.",
]);
const salad = recipe(3, "סלט ירקות", 10, ["חותכים ירקות.", "מתבלים ומערבבים."]);

describe("reading a step", () => {
  it("finds the minutes", () => {
    expect(stepMinutes("מבשלים 35 דקות")).toBe(35);
    expect(stepMinutes("צולים כשעה")).toBe(60);
    expect(stepMinutes("אופים שעה וחצי")).toBe(90);
    expect(stepMinutes("מתפיחים שעתיים")).toBe(120);
    expect(stepMinutes("מבשלים 10-12 דקות")).toBe(12);
    expect(stepMinutes("מטגנים 5 דקות, ואז מבשלים 30 דקות")).toBe(30);
    expect(stepMinutes("מבשלים 20 דק עד ריכוך")).toBe(20);
    expect(stepMinutes("מבשלים 15-20 דקות")).toBe(20);
    expect(stepMinutes("מחממים תנור ל־200 מעלות")).toBeNull();
    expect(stepMinutes("חותכים בצל")).toBeNull();
  });

  it("tells hands-on work from waiting", () => {
    expect(classifyStep("צולים בתנור כשעה")).toMatchObject({ kind: "passive", minutes: 60 });
    expect(classifyStep("מכסים ומבשלים 7 דקות")).toMatchObject({ kind: "passive", minutes: 7 });
    // hands stay busy for ten minutes too
    expect(classifyStep("חותכים את הירקות 10 דקות.")).toMatchObject({ kind: "active", minutes: 10 });
    expect(classifyStep("קוצצים בצל ומבשלים 20 דקות")).toMatchObject({ kind: "passive", minutes: 20 });
    expect(classifyStep("לשים את הבצק 10 דקות")).toMatchObject({ kind: "active", minutes: 10 });
    expect(classifyStep("מטגנים את הבצל 15 דקות")).toMatchObject({ kind: "active", minutes: 15 });
    expect(classifyStep("צורבים את הבשר ומבשלים שעה")).toMatchObject({ kind: "passive", minutes: 60 });
    // a long stew keeps its real length, so its timer does not ring an hour early
    expect(classifyStep("מבשלים על אש נמוכה 4 שעות")).toMatchObject({ kind: "passive", minutes: 240 });
    // a day in the fridge is outside today's cooking, like overnight
    expect(classifyStep("משרים במקרר 24 שעות")).toMatchObject({ kind: "active", minutes: 3 });
    expect(stepMinutes("מגישים בשעה 20:00")).toBeNull();
    expect(classifyStep("מטגנים את הבצל 5 דקות")).toMatchObject({ kind: "active", minutes: 5 });
    expect(classifyStep("מבשלים 15 דקות תוך כדי ערבוב")).toMatchObject({ kind: "active", minutes: 15 });
    expect(classifyStep("חותכים ירקות").kind).toBe("active");
    expect(classifyStep("מבשלים 20 דק עד ריכוך")).toMatchObject({ kind: "passive", minutes: 20 });
    // Waiting overnight is not part of today's cooking.
    expect(classifyStep("משרים את החומוס במים למשך הלילה")).toMatchObject({ kind: "active", minutes: 3 });
    // No time given: the oven still works by itself, warming it up does not.
    expect(classifyStep("מעבירים לתנור ב־180 מעלות")).toMatchObject({ kind: "passive" });
    expect(classifyStep("מחממים תנור ל־180 מעלות").kind).toBe("active");
  });
});

describe("buildTracks", () => {
  const tracks = buildTracks([{ r: chicken }, { r: soup }, { r: salad }, { r: recipe(4, "ריק", 5, []) }]);

  it("makes one numbered, colored track per recipe with steps", () => {
    expect(tracks).toHaveLength(3);
    expect(tracks.map((t) => t.n)).toEqual([1, 2, 3]);
    expect(tracks.map((t) => t.short)).toEqual(["עוף", "מרק", "סלט"]);
    expect(new Set(tracks.map((t) => t.color)).size).toBe(3);
  });

  it("fits guessed hands-on time to the recipe's total", () => {
    const total = tracks[0].steps.reduce((a, s) => a + s.minutes, 0);
    expect(total).toBeGreaterThanOrEqual(70);
    expect(total).toBeLessThanOrEqual(80);
  });

  it("uses two words when first words clash", () => {
    const t = buildTracks([{ r: recipe(1, "מרק עוף", 30, ["a"]) }, { r: recipe(2, "מרק עדשים", 30, ["a"]) }]);
    expect(t.map((x) => x.short)).toEqual(["מרק עוף", "מרק עדשים"]);
  });
});

describe("simulate", () => {
  const tracks = buildTracks([{ r: salad }, { r: soup }, { r: chicken }]);
  const plan = simulate(tracks);

  it("starts with the longest dish and works on others while it cooks", () => {
    expect(plan.order[0].ti).toBe(2); // chicken
    const ovenStart = plan.order.find((o) => o.ti === 2 && o.kind === "passive").at;
    const soupStart = plan.order.find((o) => o.ti === 1).at;
    expect(soupStart).toBeGreaterThan(ovenStart);
    expect(soupStart).toBeLessThan(ovenStart + 60);
  });

  it("never has the cook in two places at once", () => {
    const busy = plan.lanes.flat().filter((s) => s.kind === "active").sort((a, b) => a.start - b.start);
    for (let i = 1; i < busy.length; i++) expect(busy[i].start).toBeGreaterThanOrEqual(busy[i - 1].end);
  });

  it("is much shorter than cooking one after the other", () => {
    const serial = tracks.reduce((a, t) => a + t.steps.reduce((b, s) => b + s.minutes, 0), 0);
    expect(plan.total).toBeLessThan(serial - 30);
    expect(plan.order).toHaveLength(10);
  });
});

describe("staying with one recipe", () => {
  const lentils = recipe(4, "מג'דרה", 45, [
    "שוטפים עדשים.",
    "קוצצים 3 בצלים.",
    "מטגנים את הבצל עד שמשחים.",
    "מוסיפים אורז ועדשים ומים ומבשלים 25 דקות.",
  ]);
  const tracks = buildTracks([chicken, soup, salad, lentils].map((r) => ({ r })));
  const plan = simulate(tracks);

  it("only switches recipe when one starts cooking by itself or is done", () => {
    for (let k = 1; k < plan.order.length; k++) {
      const prev = plan.order[k - 1];
      const cur = plan.order[k];
      if (cur.ti === prev.ti) continue;
      const prevDone = prev.si === tracks[prev.ti].steps.length - 1;
      const hot = cur.si > 0 && plan.order.find((o) => o.ti === cur.ti && o.si === cur.si - 1).kind === "passive";
      expect(prev.kind === "passive" || prevDone || hot).toBe(true);
    }
  });

  it("groups the order into blocks of work per recipe", () => {
    const blocks = workBlocks(tracks, plan.order);
    expect(blocks[0]).toMatchObject({ ti: 0, from: 0, to: 2, wait: 60 }); // chicken into the oven
    expect(blocks[1]).toMatchObject({ ti: 1, from: 0, to: 2, wait: 35 }); // soup on the stove
    expect(blocks.length).toBeLessThan(plan.order.length);
  });

  it("keeps the cook on the recipe in hand during a live session", () => {
    const two = buildTracks([{ r: soup }, { r: lentils }]);
    let run = startRun(two);
    const first = currentTrack(two, run, null);
    run = completeStep(two, run, first, 1000);
    expect(currentTrack(two, run, null)).toBe(first);
    run = completeStep(two, run, first, 2000);
    expect(currentTrack(two, run, null)).toBe(first);
  });

  it("tells how much of each recipe is made", () => {
    const [t] = buildTracks([{ r: soup, factor: 2 }]);
    expect(t).toMatchObject({ factor: 2, servings: 8 });
  });
});

describe("a live session", () => {
  const tracks = buildTracks([{ r: chicken }, { r: soup }]);
  const T0 = 1_000_000;

  it("walks the cook through, starting timers for passive steps", () => {
    let run = startRun(tracks);
    expect(currentTrack(tracks, run, null)).toBe(0);
    run = completeStep(tracks, run, 0, T0); // oven on
    run = completeStep(tracks, run, 0, T0); // tray ready
    expect(tracks[0].steps[run[0].i].kind).toBe("passive");
    run = completeStep(tracks, run, 0, T0); // into the oven: timer starts
    expect(run[0].phase).toBe("waiting");
    expect(timerLeft(run[0], T0)).toBe(60 * 60000);
    // The cook is sent to the soup while the chicken roasts.
    expect(currentTrack(tracks, run, 0)).toBe(1);
  });

  it("moves a recipe on when its timer ends, and puts it first", () => {
    let run = startRun(tracks);
    for (let i = 0; i < 3; i++) run = completeStep(tracks, run, 0, T0);
    const early = tickRun(tracks, run, T0 + 59 * 60000);
    expect(early.finished).toEqual([]);
    const late = tickRun(tracks, run, T0 + 60 * 60000);
    expect(late.finished).toEqual([0]);
    expect(late.run[0]).toMatchObject({ i: 3, phase: "ready", fromTimer: true });
    expect(currentTrack(tracks, late.run, null)).toBe(0);
  });

  it("pauses, resumes and skips a timer", () => {
    let run = startRun(tracks);
    for (let i = 0; i < 3; i++) run = completeStep(tracks, run, 0, T0);
    run = toggleTimer(run, 0, T0 + 10 * 60000);
    expect(run[0].phase).toBe("paused");
    expect(timerLeft(run[0], T0 + 30 * 60000)).toBe(50 * 60000);
    run = toggleTimer(run, 0, T0 + 30 * 60000);
    expect(timerLeft(run[0], T0 + 30 * 60000)).toBe(50 * 60000);
    run = skipTimer(tracks, run, 0, T0 + 31 * 60000);
    expect(run[0]).toMatchObject({ i: 3, phase: "ready" });
  });

  it("lists what comes next", () => {
    let run = startRun(tracks);
    for (let i = 0; i < 3; i++) run = completeStep(tracks, run, 0, T0);
    // Now on the soup's first step, chicken in the oven.
    const next = upcoming(tracks, run, 1, T0 + 60000);
    expect(next[0]).toMatchObject({ ti: 1, si: 1, when: "next" });
    expect(next[1]).toMatchObject({ ti: 0, si: 3, when: "timer", ms: 59 * 60000 });
  });

  it("knows when everything is done and how long is left", () => {
    let run = startRun(tracks);
    const before = minutesLeft(tracks, run, T0);
    expect(before).toBe(simulate(tracks).total);
    let now = T0;
    let guard = 0;
    while (!allDone(run) && guard++ < 50) {
      const ti = currentTrack(tracks, run, null);
      if (ti >= 0) run = completeStep(tracks, run, ti, now);
      else {
        now += 61 * 60000;
        run = tickRun(tracks, run, now).run;
      }
    }
    expect(allDone(run)).toBe(true);
    expect(minutesLeft(tracks, run, now)).toBe(0);
  });
});

describe("kitchen resources on steps", () => {
  it("marks oven and stove steps with their size and temperature", () => {
    const [t] = buildTracks([{ r: chicken, factor: 1 }]);
    expect(t.steps[0]).toMatchObject({ resource: null, units: 0 });
    expect(t.steps[2]).toMatchObject({ resource: "oven", units: 1 });
    expect(t.steps[0].temp).toBe(200);
    const [s] = buildTracks([{ r: soup, factor: 1 }]);
    expect(s.steps[2]).toMatchObject({ resource: "stove", units: 1 });
  });

  it("a doubled oven dish takes the whole oven", () => {
    const [t] = buildTracks([{ r: chicken, factor: 2 }]);
    expect(t.steps[2]).toMatchObject({ resource: "oven", units: 2 });
  });

  it("gives an oven step the temperature set when the oven was warmed", () => {
    const [t] = buildTracks([{ r: chicken, factor: 1 }]);
    expect(t.steps[2].temp).toBe(200);
  });
});

describe("the oven and the burners", () => {
  const cake = recipe(10, "עוגה", 50, [
    "מחממים תנור ל־170 מעלות ומשמנים תבנית.",
    "מערבבים את כל המרכיבים.",
    "יוצקים לתבנית ואופים 35 דקות.",
  ]);
  const veg = recipe(11, "ירקות צלויים", 50, ["מחממים תנור ל־200 מעלות.", "חותכים ירקות.", "צולים 40 דקות."]);
  const pot = (id) => recipe(20 + id, `מרק ${id}`, 35, ["מבשלים על אש נמוכה 30 דקות."]);
  // Baking time of each oven step in the plan: [start, end) per track.
  const ovenSpans = (p) =>
    p.order.filter((o) => o.resource === "oven" && o.kind === "passive").map((o) => ({ ti: o.ti, start: o.at, end: o.at + 2 + o.minutes }));
  const overlap = (a, b) => a.start < b.end && b.start < a.end;
  const roomy = { ovenSlots: 2, burners: 4 };
  const T0 = 1_000_000;

  it("does not bake at 200° and 170° together", () => {
    const tracks = buildTracks([{ r: chicken }, { r: cake }]);
    const [a, b] = ovenSpans(simulate(tracks, undefined, null, roomy));
    expect(overlap(a, b)).toBe(false);
  });

  it("does not send the cook to heat the oven to 200° while a cake bakes at 170°", () => {
    const tracks = buildTracks([{ r: cake }, { r: veg }]);
    // the cake is in the oven, the vegetables are at "heat the oven to 200"
    let run = startRun(tracks);
    run = completeStep(tracks, run, 0, T0);
    run = completeStep(tracks, run, 0, T0);
    run = completeStep(tracks, run, 0, T0);
    expect(run[0].phase).toBe("waiting");
    expect(blockedBy(tracks, run, 1, roomy)).toBe("oven");
    // and the plan says the same
    const p = simulate(tracks, undefined, null, roomy);
    const [baking] = ovenSpans(p);
    const heat = p.order.find((o) => o.ti === 1 && o.si === 0);
    expect(heat.at < baking.start || heat.at >= baking.end).toBe(true);
  });

  it("shares a 2-slot oven at the same temperature", () => {
    const tracks = buildTracks([{ r: chicken }, { r: veg }]);
    const [a, b] = ovenSpans(simulate(tracks, undefined, null, roomy));
    expect(overlap(a, b)).toBe(true);
  });

  it("a doubled dish fills the oven", () => {
    const tracks = buildTracks([{ r: chicken, factor: 2 }, { r: veg }]);
    const [a, b] = ovenSpans(simulate(tracks, undefined, null, roomy));
    expect(overlap(a, b)).toBe(false);
  });

  it("a 1-slot oven bakes one dish at a time", () => {
    const tracks = buildTracks([{ r: chicken }, { r: veg }]);
    const [a, b] = ovenSpans(simulate(tracks, undefined, null, { ovenSlots: 1, burners: 4 }));
    expect(overlap(a, b)).toBe(false);
  });

  it("five pots on four burners: the fifth waits", () => {
    const tracks = buildTracks([1, 2, 3, 4, 5].map((i) => ({ r: pot(i) })));
    const p = simulate(tracks, undefined, null, roomy);
    expect(p.waits.filter((w) => w.resource === "stove")).toHaveLength(1);
    const six = simulate(tracks, undefined, null, { ovenSlots: 2, burners: 6 });
    expect(six.waits).toHaveLength(0);
    expect(p.total).toBeGreaterThan(six.total);
  });

  it("still schedules a dish bigger than the oven", () => {
    const tracks = buildTracks([{ r: chicken, factor: 3 }, { r: veg, factor: 2 }]);
    const p = simulate(tracks, undefined, null, { ovenSlots: 1, burners: 2 });
    expect(p.order).toHaveLength(tracks[0].steps.length + tracks[1].steps.length);
    const [a, b] = ovenSpans(p);
    expect(overlap(a, b)).toBe(false);
  });

  it("changes nothing for recipes that use neither", () => {
    const tracks = buildTracks([{ r: salad }, { r: recipe(30, "טחינה", 10, ["מערבבים טחינה ומים.", "מתבלים."]) }]);
    const before = simulate(tracks);
    expect(simulate(tracks, undefined, null, { ovenSlots: 1, burners: 2 })).toEqual(before);
    expect(before.waits).toEqual([]);
  });

  it("one kitchen time for every screen", () => {
    const tracks = buildTracks([{ r: chicken }, { r: cake }]);
    expect(kitchenTotal(tracks, roomy)).toBe(Math.round(simulate(tracks, undefined, null, roomy).total));
  });

  it("does not send the cook to a dish whose oven is busy", () => {
    const tracks = buildTracks([{ r: chicken }, { r: cake }]);
    let run = startRun(tracks);
    for (let i = 0; i < 3; i++) run = completeStep(tracks, run, 0, T0); // chicken in at 200°
    run = completeStep(tracks, run, 1, T0); // cake: oven warmed (counts as no oven use)
    run = completeStep(tracks, run, 1, T0); // batter mixed; next is baking at 170°
    expect(blockedBy(tracks, run, 1, roomy)).toBe("oven");
    expect(currentTrack(tracks, run, null, roomy)).toBe(-1);
    expect(minutesLeft(tracks, run, T0, roomy)).toBeGreaterThanOrEqual(60 + 35);
  });
});
