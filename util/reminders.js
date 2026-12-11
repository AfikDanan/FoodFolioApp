import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { getMeta, setMeta } from "./database";
import { buildTracks, kitchenTotal } from "./cookSession";
import { finishDate, normalizeTime, planStart } from "./kitchen";

// A local notification at the time to start cooking. Every native call is
// wrapped so a failure here never breaks saving a plan.
const ID_KEY = "cook_reminder_id";
const CHANNEL = "cooking";

/** startAt minus `lead` minutes, or null when that moment is not in the future. */
export function reminderTime({ startAt, lead, now }) {
  const at = new Date(startAt.getTime() - (Number(lead) || 0) * 60000);
  return at.getTime() > now.getTime() ? at : null;
}

/** When a saved cooking day should start so it is ready by its finish time; null without one. */
export function sessionStartAt(session, recipes, kitchen, now = new Date()) {
  const time = normalizeTime(session?.finishBy);
  if (!time || !session?.date) return null;
  const items = Object.entries(session.picks || {})
    .map(([id, k]) => ({ r: recipes.find((x) => x.id === Number(id)), k }))
    .filter((x) => x.r);
  if (!items.length) return null;
  const tracks = buildTracks(items.map(({ r, k }) => ({ r, factor: (k * session.people) / r.servings })));
  const [y, m, d] = session.date.split("-").map(Number);
  return planStart({
    totalMin: kitchenTotal(tracks, kitchen),
    finishAt: finishDate(new Date(y, m - 1, d), time),
    now,
  }).startAt;
}

export async function cancelCookReminder() {
  try {
    const id = await getMeta(ID_KEY);
    if (id) {
      await setMeta(ID_KEY, "");
      await Notifications.cancelScheduledNotificationAsync(id);
    }
  } catch (e) {
    // nothing scheduled, or no native support: fine
  }
}

async function hasPermission() {
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain !== false) p = await Notifications.requestPermissionsAsync();
  return !!p.granted;
}

/**
 * Replaces the cooking reminder. Resolves to the notification id, or null when
 * nothing was scheduled (off, web, time passed, no permission, or an error).
 */
export async function scheduleCookReminder({ startAt, finishBy, count, prefs, now = new Date() }) {
  await cancelCookReminder();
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
    const title = lead > 0 ? `בעוד ${lead} דק׳ מתחילים לבשל` : "מתחילים לבשל";
    const body = lead > 0
      ? `כדי שהכל יהיה מוכן ב־${finishBy} (${count} מתכונים).`
      : `כדי שהכל יהיה מוכן ב־${finishBy}, הגיע הזמן להתחיל (${count} מתכונים).`;
    const id = await Notifications.scheduleNotificationAsync({
      content: { title, body },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
    await setMeta(ID_KEY, id);
    return id;
  } catch (e) {
    return null;
  }
}
