// The background import queue's logic with an in-memory job table and fake API / notifications.
jest.mock("../database", () => ({}));
jest.mock("../importLink", () => ({}));
jest.mock("../importAlerts", () => ({}));
jest.mock("../telemetry", () => ({ track: jest.fn() }));

import { createImportQueue, MAX_ATTEMPTS, FAILED_KEEP_DAYS } from "../importQueue";
import { sameSource } from "../importRecipe";

const draft = (title = "פשטידה") => ({ title, ingredients: [], steps: ["א"], suggestedCategory: null });
const codeError = (code) => Object.assign(new Error(code), { code });

const consent = { on: true };
beforeEach(() => {
  consent.on = true;
});

function setup({ recipes = [], importLink } = {}) {
  let jobs = [];
  let nextId = 1;
  const saved = [];
  const deps = {
    addImportJob: jest.fn(async ({ url, text }) => {
      jobs.push({ id: nextId, url, text: text || null, status: "pending", error: null, attempts: 0, created_at: nextId });
      return nextId++;
    }),
    fetchImportJobs: jest.fn(async () => [...jobs].reverse().map((j) => ({ ...j }))),
    updateImportJob: jest.fn(async (id, patch) => {
      jobs = jobs.map((j) => (j.id === id ? { ...j, ...patch } : j));
    }),
    deleteImportJob: jest.fn(async (id) => {
      jobs = jobs.filter((j) => j.id !== id);
    }),
    fetchAllCategories: jest.fn(async () => [{ id: 1, name: "עיקריות" }]),
    fetchAllRecipesWithCategories: jest.fn(async () => [...recipes, ...saved]),
    importLink: importLink || jest.fn(async () => draft()),
    saveImportedRecipe: jest.fn(async (result, { sourceUrl }) => {
      const recipe = { id: 100 + saved.length, title: result.title, source_url: sourceUrl };
      saved.push(recipe);
      return { id: recipe.id, title: recipe.title };
    }),
    sameSource,
    hasConsent: () => consent.on,
    notifyImported: jest.fn(async () => {}),
    notifyImportFailed: jest.fn(async () => {}),
    notifyAlreadySaved: jest.fn(async () => {}),
    track: jest.fn(),
  };
  const queue = createImportQueue(deps);
  return { queue, deps, saved, jobs: () => jobs, setJobs: (j) => (jobs = j) };
}

const SHARE = { url: "https://example.com/cake", text: "caption" };

it("imports a shared link in the background: saves the recipe, deletes the job and notifies", async () => {
  const { queue, deps, saved, jobs } = setup();
  const res = await queue.enqueueShare(SHARE);
  expect(res).toEqual({ status: "queued", jobId: 1 });
  await queue.runQueue();
  expect(deps.importLink).toHaveBeenCalledWith(SHARE.url, ["עיקריות"], "caption");
  expect(deps.saveImportedRecipe).toHaveBeenCalledWith(draft(), { sourceUrl: SHARE.url, categories: [{ id: 1, name: "עיקריות" }] });
  expect(saved).toHaveLength(1);
  expect(jobs()).toEqual([]);
  expect(deps.notifyImported).toHaveBeenCalledWith({ id: 100, title: "פשטידה" });
  expect(deps.track).toHaveBeenCalledWith("import_succeeded", { source: "link", recipe_count: 1 });
});

it("takes the first recipe of a list, and an empty list is no recipe", async () => {
  const a = setup({ importLink: jest.fn(async () => [draft("ראשון"), draft("שני")]) });
  await a.queue.enqueueShare(SHARE);
  await a.queue.runQueue();
  expect(a.saved.map((r) => r.title)).toEqual(["ראשון"]);

  const b = setup({ importLink: jest.fn(async () => []) });
  await b.queue.enqueueShare(SHARE);
  await b.queue.runQueue();
  expect(b.jobs()[0]).toMatchObject({ status: "failed", error: "no-recipe" });
});

it("a link already saved as a recipe adds no job and says so", async () => {
  const recipe = { id: 7, title: "ישנה", source_url: "https://www.example.com/cake/" };
  const { queue, deps, jobs } = setup({ recipes: [recipe] });
  const res = await queue.enqueueShare(SHARE);
  expect(res).toEqual({ status: "duplicate", recipeId: 7 });
  expect(deps.notifyAlreadySaved).toHaveBeenCalledWith(recipe);
  expect(jobs()).toEqual([]);
  expect(deps.importLink).not.toHaveBeenCalled();
});

it("the same share delivered twice is imported once", async () => {
  let release;
  const { queue, deps, jobs } = setup({ importLink: jest.fn(() => new Promise((r) => (release = () => r(draft())))) });
  const [a, b] = await Promise.all([queue.enqueueShare(SHARE), queue.enqueueShare({ url: "https://example.com/cake#x" })]);
  expect(b).toEqual({ status: "queued", jobId: a.jobId });
  expect(jobs()).toHaveLength(1);
  await new Promise((r) => setTimeout(r, 0));
  release();
  await queue.runQueue();
  expect(deps.importLink).toHaveBeenCalledTimes(1);
  expect(deps.saveImportedRecipe).toHaveBeenCalledTimes(1);
});

it("a network error puts the job back to pending with one more attempt, and the third one fails it", async () => {
  const importLink = jest.fn(async () => {
    throw codeError("network");
  });
  const { queue, deps, jobs } = setup({ importLink });
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(jobs()[0]).toMatchObject({ status: "pending", attempts: 1 });
  expect(deps.notifyImportFailed).not.toHaveBeenCalled();
  await queue.runQueue(); // next app foreground
  expect(jobs()[0]).toMatchObject({ status: "pending", attempts: 2 });
  await queue.runQueue();
  expect(MAX_ATTEMPTS).toBe(3);
  expect(jobs()[0]).toMatchObject({ status: "failed", error: "network", attempts: 3 });
  expect(deps.notifyImportFailed).toHaveBeenCalledTimes(1);
  expect(deps.notifyImportFailed).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }), "network");
  expect(deps.track).toHaveBeenCalledWith("import_failed", { source: "link", error: "network" });
});

it("a timeout is retried like a network error", async () => {
  const { queue, jobs } = setup({ importLink: jest.fn(async () => { throw codeError("timeout"); }) });
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(jobs()[0]).toMatchObject({ status: "pending", attempts: 1 });
});

it("a network error does not hold back a job that was shared later", async () => {
  const importLink = jest.fn(async (url) => {
    if (url.includes("down")) throw codeError("network");
    return draft("שני");
  });
  const { queue, saved, jobs } = setup({ importLink });
  await queue.enqueueShare({ url: "https://down.example.com/a" });
  await queue.runQueue();
  await queue.enqueueShare({ url: "https://ok.example.com/b" });
  await queue.runQueue();
  expect(saved.map((r) => r.title)).toEqual(["שני"]);
  expect(jobs().map((j) => j.status)).toEqual(["pending"]);
});

it("rate limiting fails at once, without retrying", async () => {
  const { queue, deps, jobs } = setup({ importLink: jest.fn(async () => { throw codeError("rate-limited"); }) });
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(jobs()[0]).toMatchObject({ status: "failed", error: "rate-limited" });
  expect(deps.notifyImportFailed).toHaveBeenCalledWith(expect.anything(), "rate-limited");
});

it("no recipe in a TikTok post is reported as social-no-recipe", async () => {
  const { queue, deps, jobs } = setup({ importLink: jest.fn(async () => { throw codeError("no-recipe"); }) });
  await queue.enqueueShare({ url: "https://www.tiktok.com/@cook/video/7311" });
  await queue.runQueue();
  expect(jobs()[0]).toMatchObject({ status: "failed", error: "social-no-recipe" });
  expect(deps.notifyImportFailed).toHaveBeenCalledWith(expect.anything(), "social-no-recipe");
  expect(deps.track).toHaveBeenCalledWith("import_failed", { source: "tiktok", error: "social-no-recipe" });
});

it("an unknown error fails the job with the generic code", async () => {
  const { queue, jobs } = setup({ importLink: jest.fn(async () => { throw new Error("boom"); }) });
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(jobs()[0]).toMatchObject({ status: "failed", error: "failed" });
});

it("a failed notification does not undo a saved recipe", async () => {
  const { queue, deps, saved, jobs } = setup();
  jest.spyOn(console, "warn").mockImplementation(() => {});
  deps.notifyImported.mockRejectedValue(new Error("no permission"));
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(saved).toHaveLength(1);
  expect(jobs()).toEqual([]);
});

it("jobs left running by a killed app go back to pending and are imported on start", async () => {
  const { queue, saved, jobs, setJobs } = setup();
  setJobs([{ id: 5, url: SHARE.url, text: null, status: "running", error: null, attempts: 1, created_at: 1 }]);
  await queue.runQueue();
  expect(saved).toHaveLength(1);
  expect(jobs()).toEqual([]);
});

it("imports the oldest job first, one at a time", async () => {
  const order = [];
  const importLink = jest.fn(async (url) => {
    order.push(url);
    return draft(url);
  });
  const { queue } = setup({ importLink });
  await queue.enqueueShare({ url: "https://a.com/1" });
  await queue.enqueueShare({ url: "https://b.com/2" });
  await queue.runQueue();
  expect(order).toEqual(["https://a.com/1", "https://b.com/2"]);
});

it("sharing a failed link again retries that job instead of adding another", async () => {
  const importLink = jest.fn().mockRejectedValueOnce(codeError("failed")).mockResolvedValue(draft());
  const { queue, jobs, saved } = setup({ importLink });
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(jobs()[0].status).toBe("failed");
  const res = await queue.enqueueShare(SHARE);
  expect(res.jobId).toBe(1);
  await queue.runQueue();
  expect(saved).toHaveLength(1);
  expect(jobs()).toEqual([]);
});

it("retryJob resets a failed job and runs it; removeJob deletes it", async () => {
  const importLink = jest.fn().mockRejectedValueOnce(codeError("rate-limited")).mockResolvedValue(draft());
  const { queue, jobs, saved } = setup({ importLink });
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(jobs()[0]).toMatchObject({ status: "failed", attempts: 1 });
  await queue.retryJob(1);
  await queue.runQueue();
  expect(saved).toHaveLength(1);

  importLink.mockRejectedValueOnce(codeError("failed"));
  await queue.enqueueShare({ url: "https://x.com/y" });
  await queue.runQueue();
  const failedId = (await queue.listJobs())[0].id;
  await queue.removeJob(failedId);
  expect(jobs().find((j) => j.id === failedId)).toBeUndefined();
});

it("tells subscribers about every change until they unsubscribe", async () => {
  const { queue } = setup();
  const seen = [];
  const off = queue.subscribe((jobs) => seen.push(jobs.map((j) => j.status).join()));
  await queue.enqueueShare(SHARE);
  await queue.runQueue();
  expect(seen[0]).toBe("pending");
  expect(seen).toContain("running");
  expect(seen[seen.length - 1]).toBe("");
  off();
  const n = seen.length;
  await queue.enqueueShare({ url: "https://z.com/1" });
  await queue.runQueue();
  expect(seen).toHaveLength(n);
});

describe("cleanup of failed jobs", () => {
  const DAY = 86400000;
  const failedJob = (id, daysOld, status = "failed") => ({ id, url: `https://example.com/${id}`, text: null, status, error: "no-recipe", attempts: 1, created_at: Date.now() - daysOld * DAY });

  it("keeps failed jobs for FAILED_KEEP_DAYS = 7", () => expect(FAILED_KEEP_DAYS).toBe(7));

  it("start() deletes failed jobs older than 7 days and keeps recent ones", async () => {
    const { queue, jobs, setJobs, deps } = setup();
    setJobs([failedJob(1, 8), failedJob(2, 6), failedJob(3, 30), failedJob(4, 0)]);
    const stop = queue.start();
    await queue.runQueue();
    expect(jobs().map((j) => j.id).sort()).toEqual([2, 4]);
    expect(deps.deleteImportJob).toHaveBeenCalledTimes(2);
    stop();
  });

  it("never deletes pending or running jobs, however old", async () => {
    const { queue, jobs, setJobs } = setup({ importLink: jest.fn(async () => { throw codeError("network"); }) });
    setJobs([failedJob(1, 20, "pending"), failedJob(2, 20, "running"), failedJob(3, 20)]);
    await queue.runQueue();
    expect(jobs().map((j) => j.id)).not.toContain(3);
    expect(jobs().map((j) => j.id).sort()).toEqual([1, 2]); // still queued (the network is down), not cleaned up
  });

  it("tells subscribers when old failed jobs were deleted", async () => {
    const { queue, setJobs } = setup();
    setJobs([failedJob(1, 9)]);
    const seen = jest.fn();
    queue.subscribe(seen);
    await queue.runQueue();
    expect(seen).toHaveBeenCalledWith([]);
  });
});

it("saves a shared link but sends nothing to the backend before the privacy policy is approved", async () => {
  consent.on = false;
  const { queue, deps, jobs } = setup();
  const res = await queue.enqueueShare(SHARE);
  expect(res).toEqual({ status: "queued", jobId: 1 });
  await queue.runQueue();
  expect(deps.importLink).not.toHaveBeenCalled();
  expect(jobs()).toHaveLength(1);
  expect(jobs()[0].status).toBe("pending");

  consent.on = true; // the person approves: the app starts the queue
  const stop = queue.start();
  await queue.runQueue();
  stop();
  expect(deps.importLink).toHaveBeenCalledTimes(1);
  expect(jobs()).toEqual([]);
});
