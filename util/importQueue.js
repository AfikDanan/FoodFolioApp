import { AppState } from "react-native";
import {
  addImportJob,
  deleteImportJob,
  fetchAllCategories,
  fetchAllRecipesWithCategories,
  fetchImportJobs,
  updateImportJob,
} from "./database";
import { importLink, saveImportedRecipe } from "./importLink";
import { sameSource } from "./importRecipe";
import { socialKind } from "./importErrors";
import { notifyAlreadySaved, notifyImported, notifyImportFailed } from "./importAlerts";
import { track } from "./telemetry";
import { hasConsent } from "./privacyConsent";
import { EVENTS } from "../constants/telemetryEvents";

// Links shared into the app are saved in the import_queue table and imported one at a time, without a review step.
// Job states: pending (waiting) -> running -> deleted (saved) | failed (kept, with an error code, until the person
// retries or removes it, or FAILED_KEEP_DAYS pass). A network or timeout error puts the job back to pending, up to MAX_ATTEMPTS times in all.
export const MAX_ATTEMPTS = 3;
// Failed jobs are not shown anywhere but the notification, so old ones are deleted at the start of a run.
export const FAILED_KEEP_DAYS = 7;
const RETRYABLE = ["network", "timeout"];

const defaultDeps = {
  addImportJob,
  deleteImportJob,
  fetchAllCategories,
  fetchAllRecipesWithCategories,
  fetchImportJobs,
  updateImportJob,
  importLink,
  saveImportedRecipe,
  sameSource,
  hasConsent: () => hasConsent(),
  notifyAlreadySaved,
  notifyImported,
  notifyImportFailed,
  track: (name, props) => track(EVENTS[name], props),
};

const quietly = async (fn) => {
  try {
    await fn();
  } catch (e) {
    console.warn("Import queue side effect failed:", e?.message);
  }
};

/** The queue, with its database, API and notifications passed in so it can be tested without any of them. */
export function createImportQueue(overrides = {}) {
  const d = { ...defaultDeps, ...overrides };
  const listeners = new Set();
  let running = null; // the promise of the run in progress
  let again = false; // a run was asked for while one was in progress

  const listJobs = () => d.fetchImportJobs();

  const emit = async () => {
    if (!listeners.size) return;
    let jobs;
    try {
      jobs = await listJobs();
    } catch (e) {
      return;
    }
    listeners.forEach((l) => l(jobs));
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  const sourceOf = (job) => socialKind(job.url) || "link";

  async function fail(job, code, attempts) {
    await d.updateImportJob(job.id, { status: "failed", error: code, attempts });
    d.track("import_failed", { source: sourceOf(job), error: code });
    await quietly(() => d.notifyImportFailed({ ...job, status: "failed", error: code }, code));
  }

  // Imports one job. Resolves "stop" when the network is down and the rest of the run should wait.
  async function processJob(job) {
    await d.updateImportJob(job.id, { status: "running" });
    await emit();
    try {
      const categories = (await d.fetchAllCategories()) || [];
      let result = await d.importLink(job.url, categories.map((c) => c.name), job.text || "");
      if (Array.isArray(result)) {
        if (!result.length) throw Object.assign(new Error("empty"), { code: "no-recipe" });
        result = result[0];
      }
      const recipe = await d.saveImportedRecipe(result, { sourceUrl: job.url, categories });
      await d.deleteImportJob(job.id);
      d.track("import_succeeded", { source: sourceOf(job), recipe_count: 1 });
      await quietly(() => d.notifyImported(recipe));
    } catch (e) {
      const code = e?.code || "failed";
      const attempts = job.attempts + 1;
      if (RETRYABLE.includes(code) && attempts < MAX_ATTEMPTS) {
        // offline: try again on the next app start / foreground / share, and do not burn the other jobs now
        await d.updateImportJob(job.id, { status: "pending", attempts });
        await emit();
        return "stop";
      }
      const shown = code === "no-recipe" && socialKind(job.url) ? "social-no-recipe" : code;
      await fail(job, shown, attempts);
    }
    await emit();
    return null;
  }

  async function loop() {
    // Single flight: a job still marked running now belongs to an app that was killed.
    const deferred = new Set(); // jobs that hit the network this run: not tried again until the next run
    let first = true;
    do {
      again = false;
      let jobs = [...(await listJobs())].reverse(); // oldest first
      if (first) {
        first = false;
        const expired = jobs.filter((j) => j.status === "failed" && Date.now() - j.created_at > FAILED_KEEP_DAYS * 86400000);
        for (const j of expired) await d.deleteImportJob(j.id);
        if (expired.length) {
          jobs = jobs.filter((j) => !expired.includes(j));
          await emit();
        }
        const stale = jobs.filter((j) => j.status === "running");
        for (const j of stale) await d.updateImportJob(j.id, { status: "pending" });
        if (stale.length) jobs = [...(await listJobs())].reverse();
      }
      for (const job of jobs) {
        if (job.status !== "pending" || deferred.has(job.id)) continue;
        if ((await processJob(job)) === "stop") {
          deferred.add(job.id);
          break;
        }
      }
    } while (again);
  }

  /** Imports every pending job. A call while a run is in progress asks it to look again, and returns the same promise. */
  function runQueue() {
    // Nothing goes to the backend before the privacy policy is approved; jobs wait, and start() runs them after.
    if (!d.hasConsent()) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = loop()
      .catch((e) => console.warn("Import queue failed:", e))
      .finally(() => {
        running = null;
      });
    return running;
  }

  // Shares are handled one after another, so the same link delivered twice at once is still one job.
  let enqueueChain = Promise.resolve();

  /** A link was shared into the app. Resolves { status: "duplicate", recipeId } or { status: "queued", jobId }. */
  function enqueueShare(share) {
    const run = enqueueChain.then(() => enqueueNow(share));
    enqueueChain = run.catch(() => {});
    return run;
  }

  async function enqueueNow({ url, text }) {
    const recipes = (await d.fetchAllRecipesWithCategories()) || [];
    const saved = recipes.find((r) => d.sameSource(r.source_url, url));
    if (saved) {
      await quietly(() => d.notifyAlreadySaved(saved));
      return { status: "duplicate", recipeId: saved.id };
    }
    const same = (await listJobs()).find((j) => d.sameSource(j.url, url));
    let jobId;
    if (same && same.status !== "failed") {
      // the same share delivered twice (Android does this): one import
      return { status: "queued", jobId: same.id };
    }
    if (same) {
      jobId = same.id;
      await d.updateImportJob(jobId, { status: "pending", attempts: 0, error: null, text: text || same.text });
    } else {
      jobId = await d.addImportJob({ url, text });
    }
    await emit();
    runQueue();
    return { status: "queued", jobId };
  }

  async function retryJob(id) {
    await d.updateImportJob(id, { status: "pending", attempts: 0, error: null });
    await emit();
    runQueue();
  }

  async function removeJob(id) {
    await d.deleteImportJob(id);
    await emit();
  }

  /** Runs the queue now and whenever the app comes to the front. Returns the function that stops listening. */
  function start() {
    runQueue();
    const sub = AppState.addEventListener?.("change", (s) => s === "active" && runQueue());
    return () => sub?.remove?.();
  }

  return { enqueueShare, runQueue, retryJob, removeJob, subscribe, listJobs, start };
}

const queue = createImportQueue();
export const { enqueueShare, runQueue, retryJob, removeJob, subscribe, listJobs } = queue;
export const startImportQueue = queue.start;
