import { AppState, Platform } from "react-native";
import Constants from "expo-constants";
import { POSTHOG_HOST, POSTHOG_KEY } from "../constants/config";
import { EVENTS } from "../constants/telemetryEvents";
import { getMeta, setMeta } from "./database";
import { getPrefs } from "./prefs";
import { hasConsent } from "./privacyConsent";

// Anonymous usage telemetry: the only module that talks to PostHog (see docs/telemetry.md).
// A thin client on purpose: no SDK, no native code, no person profiles, no IP/geo.
// Never send names, recipe content, titles, or links: only event names and small flags/counts.

const ID_KEY = "telemetry_id";
const BATCH_AT = 20;
const FLUSH_EVERY_MS = 30000;
const MAX_KEPT = 100;
const MAX_STRING = 40;
const DENIED_KEYS = new Set(["title", "name", "url", "text", "ingredients", "steps", "sourceUrl"]);

let cfg = { key: POSTHOG_KEY, platform: Platform.OS, force: false };
let queue = [];
let distinctId = null;
let enabled = true;
let started = false;
let inFlight = false; // one request at a time keeps events in order
let timer = null;
let appStateSub = null;

// Tests only: the module disables itself under jest, so a test switches it on here.
export function __setTestConfig(next = {}) {
  cfg = { key: POSTHOG_KEY, platform: Platform.OS, force: false, ...next };
  queue = [];
  distinctId = null;
  enabled = true;
  started = false;
  inFlight = false;
  stopTimers();
}

const active = () =>
  !!cfg.key &&
  cfg.platform !== "web" &&
  (cfg.force || process.env.NODE_ENV !== "test") &&
  enabled &&
  hasConsent() && // nothing is queued or sent before the person approved the current privacy policy
  getPrefs().telemetry !== false;

function cleanProps(props) {
  const out = {};
  if (!props || typeof props !== "object") return out;
  for (const [k, v] of Object.entries(props)) {
    if (DENIED_KEYS.has(k)) continue;
    if (typeof v === "string" ? v.length <= MAX_STRING : typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) {
      out[k] = v;
    }
  }
  return out;
}

function locale() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || "unknown";
  } catch (e) {
    return "unknown";
  }
}

function baseProps() {
  return {
    $process_person_profile: false,
    $geoip_disable: true,
    $lib: "foodfolio-rn",
    app_version: Constants.expoConfig?.version ?? "unknown",
    platform: cfg.platform,
    locale: locale(),
  };
}

function stopTimers() {
  clearInterval(timer);
  timer = null;
  appStateSub?.remove?.();
  appStateSub = null;
}

async function ensureId() {
  if (distinctId) return false;
  const saved = await getMeta(ID_KEY);
  if (saved) {
    distinctId = saved;
    return false;
  }
  distinctId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  await setMeta(ID_KEY, distinctId);
  return true;
}

// The anonymous id (created on first use); Settings shows it so a person can ask for their usage data to be deleted.
export async function getTelemetryId() {
  await ensureId();
  return distinctId;
}

export async function flush() {
  if (inFlight || !active() || !queue.length || !distinctId) return;
  inFlight = true;
  const sending = queue;
  queue = [];
  try {
    const res = await fetch(`${POSTHOG_HOST}/batch/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: cfg.key, batch: sending }),
    });
    if (res && res.ok === false) throw new Error(`status ${res.status}`);
  } catch (e) {
    // keep what could not be sent (the oldest go first past MAX_KEPT)
    queue = [...sending, ...queue].slice(-MAX_KEPT);
  } finally {
    inFlight = false;
  }
}

function enqueue(event, props) {
  if (!distinctId) return;
  queue.push({
    event,
    distinct_id: distinctId,
    timestamp: new Date().toISOString(),
    properties: { ...baseProps(), ...cleanProps(props) },
  });
  if (queue.length > MAX_KEPT) queue = queue.slice(-MAX_KEPT);
  if (queue.length >= BATCH_AT) flush();
}

function startTimers() {
  if (timer || appStateSub) return;
  timer = setInterval(() => {
    if (AppState.currentState === "active") flush();
  }, FLUSH_EVERY_MS);
  appStateSub = AppState.addEventListener?.("change", (s) => {
    if (s === "background") flush();
  });
}

async function begin(opened) {
  try {
    if (!active() || started) return;
    started = true;
    const isNew = await ensureId();
    if (!active()) return;
    if (isNew) enqueue(EVENTS.app_installed);
    if (opened) enqueue(EVENTS.app_opened);
    startTimers();
  } catch (e) {
    // telemetry must never break the app
  }
}

// Once at startup, after the database and prefs are loaded, and only once the privacy policy is approved
// (App.js calls it at start if so, otherwise right after the person accepts).
export const initTelemetry = () => begin(true);

export function track(event, props) {
  try {
    if (!active() || !distinctId) return;
    enqueue(event, props);
  } catch (e) {
    // telemetry must never break the app
  }
}

export const trackScreen = (name) => track(EVENTS.screen_viewed, { screen: name });

// Called from the privacy switch in Settings (prefs.telemetry is saved by the caller).
export function setTelemetryEnabled(on) {
  try {
    enabled = !!on;
    if (!enabled) {
      queue = [];
      stopTimers();
      started = false;
    } else if (!started) {
      begin(false);
    }
  } catch (e) {
    // telemetry must never break the app
  }
}

// Paywall not built yet; call these from it.
export const trackPaywallViewed = (props) => track(EVENTS.paywall_viewed, props);
export const trackTrialStarted = (props) => track(EVENTS.trial_started, props);
export const trackSubscriptionStarted = (props) => track(EVENTS.subscription_started, props);
