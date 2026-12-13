import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { buildTracks } from "./cookSession";
import { sessionMinutes } from "./prepList";
import { finishDate, normalizeTime, planStart } from "./kitchen";
import { resolveItems } from "./cookItems";

// A local notification at the time to start cooking. Every native call is
// wrapped so a failure here never breaks saving a plan.
// Two kinds: the saved cooking day ("day") and the quick-cook button ("quick").
// Each has one fixed notification identifier, so scheduling again replaces it.
const identifierOf = (kind) => `cook-reminder-${kind === "quick" ? "quick" : "day"}`;
// Schedule/cancel calls run one after another, so fast repeats cannot interleave.
let chain = Promise.resolve();
const serialized = (fn) => {
  const run = chain.then(fn, fn);
  chain = run.catch(() => {});
  return run;
};
const CHANNEL = "cooking";

/** startAt minus `lead` minutes, or null when that moment is not in the future. */
export function reminderTime({ startAt, lead, now }) {
  const at = new Date(startAt.getTime() - (Number(lead) || 0) * 60000);
  return at.getTime() > now.getTime() ? at : null;
}

/** When a saved cooking day should start so it is ready by its finish time; null without one. */
export function sessionStartAt(session, recipes, kitchen, now = new Date(), prepFirst = false) {
  const time = normalizeTime(session?.finishBy);
  if (!time || !session?.date) return null;
  const items = Object.entries(session.picks || {})
    .map(([id, k]) => ({ r: recipes.find((x) => x.id === Number(id)), k }))
    .filter((x) => x.r);
  if (!items.length) return null;
  const tracks = buildTracks(items.map(({ r, k }) => ({ r, factor: (k * session.people) / r.servings })));
  const [y, m, d] = session.date.split("-").map(Number);
  return planStart({
    totalMin: sessionMinutes(tracks, kitchen, prepFirst),
    finishAt: finishDate(new Date(y, m - 1, d), time, now),
    now,
  }).startAt;
}

async function cancelNow(kind) {
  try {
    await Notifications.cancelScheduledNotificationAsync(identifierOf(kind));
  } catch (e) {
    // nothing scheduled, or no native support: fine
  }
}

export const cancelCookReminder = (kind = "day") => serialized(() => cancelNow(kind));

async function hasPermission() {
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain !== false) p = await Notifications.requestPermissionsAsync();
  return !!p.granted;
}

/**
 * Replaces the cooking reminder. Resolves to the notification id, or null when
 * nothing was scheduled (off, web, time passed, no permission, or an error).
 */
export const scheduleCookReminder = (args) => serialized(() => scheduleNow(args));

async function scheduleNow({ startAt, finishBy, count, prefs, kind = "day", now = new Date() }) {
  await cancelNow(kind);
  const { on, lead } = prefs?.reminder || {};
  if (!on || Platform.OS === "web") return null;
  const at = reminderTime({ startAt, lead, now });
  if (!at) return null;
  try {
    if (!(await hasPermission())) return null;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: "תזכורות בישול",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const recipes = count === 1 ? "מתכון אחד" : `${count} מתכונים`;
    const title = lead > 0 ? `בעוד ${lead} דק׳ מתחילים לבשל` : "מתחילים לבשל";
    const body = lead > 0
      ? `כדי שהכל יהיה מוכן ב־${finishBy} (${recipes}).`
      : `כדי שהכל יהיה מוכן ב־${finishBy}, הגיע הזמן להתחיל (${recipes}).`;
    const id = await Notifications.scheduleNotificationAsync({
      identifier: identifierOf(kind),
      content: { title, body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
    return id;
  } catch (e) {
    return null;
  }
}

/**
 * Brings the saved cooking day's reminder in line with the session. Returns the
 * reminder's start Date, or null when none was scheduled. Cooking right now
 * only cancels it (the reminder would fire for a run that already started).
 */
export async function syncDayReminder({ session, recipes, prefs, cookingNow = false, now = new Date() }) {
  const startAt = !cookingNow && session ? sessionStartAt(session, recipes, prefs.kitchen, now, prefs.prepFirst) : null;
  if (!startAt) {
    await cancelCookReminder();
    return null;
  }
  const id = await scheduleCookReminder({
    startAt,
    finishBy: session.finishBy,
    count: Object.keys(session.picks).length,
    prefs,
    now,
  });
  return id ? new Date(startAt.getTime() - prefs.reminder.lead * 60000) : null;
}

/**
 * Brings the reminder of a planned cook (the "quick" one) in line with it: scheduled at its start when it has a finish
 * time, cancelled otherwise. Returns the reminder's Date, or null when none was scheduled.
 */
export async function syncPlannedReminder({ planned, recipes, prefs, now = new Date() }) {
  const time = normalizeTime(planned?.finishBy);
  const tracks = planned && time ? buildTracks(resolveItems(planned.items || [], recipes)) : [];
  if (!tracks.length) {
    await cancelCookReminder("quick");
    return null;
  }
  const [y, m, d] = planned.date.split("-").map(Number);
  const { startAt } = planStart({ totalMin: sessionMinutes(tracks, prefs.kitchen, prefs.prepFirst), finishAt: finishDate(new Date(y, m - 1, d), time, now), now });
  const id = await scheduleCookReminder({ startAt, finishBy: time, count: tracks.length, prefs, kind: "quick", now });
  return id ? new Date(startAt.getTime() - prefs.reminder.lead * 60000) : null;
}
