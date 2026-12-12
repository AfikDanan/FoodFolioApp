import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { getMeta, setMeta } from "./database";

// Cooking timers as local notifications, so they ring when the app is in the background.
// Every native call is wrapped: a failure here never breaks cooking. Skipped on web.
// SCHEDULE_EXACT_ALARM is declared in app.json, but on Android 14+ it is not granted by default.
// Without it the alarms may be inexact (a few minutes late in Doze) unless the user allows
// "Alarms & reminders" for the app in system settings. The app is side-loaded, not on Play.
const CHANNEL = "timers";
const META = "timer_alerts";

let ids = null; // key -> { id, endAt }; mirrored in the meta store so a restarted app can still cancel
let channelReady = false;
// Calls run one after another, so fast repeats cannot interleave.
let chain = Promise.resolve();
const serialized = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};

async function load() {
  if (ids) return ids;
  try {
    ids = JSON.parse((await getMeta(META)) || "{}") || {};
  } catch (e) {
    ids = {};
  }
  return ids;
}
const save = async () => {
  try {
    await setMeta(META, JSON.stringify(ids));
  } catch (e) {
    // memory copy still works
  }
};

async function hasPermission() {
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain !== false) p = await Notifications.requestPermissionsAsync();
  return !!p.granted;
}

async function cancelNow(key) {
  const map = await load();
  const entry = map[key];
  if (!entry) return;
  delete map[key];
  try {
    await Notifications.cancelScheduledNotificationAsync(entry.id);
  } catch (e) {
    // already fired or no native support: fine
  }
  await save();
}

async function scheduleNow({ key, endAt, title, body }) {
  if (Platform.OS === "web") return null;
  const map = await load();
  // already scheduled for the same moment (the screen re-syncs on every change): keep it
  if (map[key] && Math.abs(map[key].endAt - endAt) < 1000) return map[key].id;
  await cancelNow(key);
  if (!(endAt > Date.now())) return null;
  try {
    if (!(await hasPermission())) return null;
    if (Platform.OS === "android" && !channelReady) {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "טיימרים",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        vibrationPattern: [0, 500, 250, 500],
      });
      channelReady = true;
    }
    const id = await Notifications.scheduleNotificationAsync({
      content: { title, body, sound: "default", data: { kind: "timer", key } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endAt), channelId: CHANNEL },
    });
    map[key] = { id, endAt };
    await save();
    return id;
  } catch (e) {
    return null;
  }
}

/** Rings at `endAt` (ms). Replaces an alert with the same key. Resolves to the notification id or null. */
export const scheduleTimerAlert = (args) => serialized(() => scheduleNow(args));

export const cancelTimerAlert = (key) => serialized(() => cancelNow(key));

/** Cancels every alert whose key starts with `prefix` (all of them when omitted). */
export const cancelAllTimerAlerts = (prefix = "") =>
  serialized(async () => {
    const map = await load();
    for (const key of Object.keys(map)) if (key.startsWith(prefix)) await cancelNow(key);
  });

// True while a cooking screen is focused: it shows its own toast, so a ringing timer needs no banner.
let cookingScreenActive = false;
export const setCookingScreenActive = (active) => {
  cookingScreenActive = !!active;
};
export const isCookingScreenActive = () => cookingScreenActive;

/** Foreground notification behavior (for Notifications.setNotificationHandler). */
export const notificationBehavior = (notification) => {
  const isTimer = notification?.request?.content?.data?.kind === "timer";
  return {
    shouldShowBanner: isTimer ? !isCookingScreenActive() : true,
    shouldShowList: true,
    shouldPlaySound: isTimer,
    shouldSetBadge: false,
  };
};

// For tests: forget the in-memory state.
export const _resetTimerAlerts = () => {
  ids = null;
  channelReady = false;
};
