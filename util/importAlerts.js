import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { errorFor } from "./importErrors";
import { hasPermission } from "./notifyPermission";

// Notifications for links imported in the background: saved, could not be saved, already in the book.
// One per share, shown at once (the person has gone back to the app they shared from). Every native call is
// wrapped so a notification problem never breaks the import. Nothing happens on web.
export const IMPORT_CHANNEL = "imports";
export const FAILED_CATEGORY = "import-failed";

let setupDone = false;
async function setup() {
  if (setupDone) return;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(IMPORT_CHANNEL, {
      name: "ייבוא מתכונים",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
  await Notifications.setNotificationCategoryAsync(FAILED_CATEGORY, [
    { identifier: "retry", buttonTitle: "נסו שוב", options: { opensAppToForeground: true } },
    { identifier: "manual", buttonTitle: "הוספה ידנית", options: { opensAppToForeground: true } },
  ]);
  setupDone = true;
}

/** Asks for permission to notify (the first background share is the moment). Resolves whether it is allowed. */
export async function askImportPermission() {
  if (Platform.OS === "web") return false;
  try {
    return await hasPermission();
  } catch (e) {
    return false;
  }
}

async function show(content) {
  if (Platform.OS === "web") return null;
  try {
    // no prompt here: the person may be in another app, and asking is done when they share
    if (!(await Notifications.getPermissionsAsync()).granted) return null;
    await setup();
    return await Notifications.scheduleNotificationAsync({
      content: { ...content, sound: false },
      trigger: Platform.OS === "android" ? { channelId: IMPORT_CHANNEL } : null,
    });
  } catch (e) {
    return null;
  }
}

/** A recipe was imported and saved. `recipe` is { id, title }. */
export const notifyImported = (recipe) =>
  show({
    title: "המתכון נשמר",
    body: `״${recipe.title}״ נוסף לספר המתכונים.`,
    data: { kind: "import", recipeId: recipe.id },
  });

/** The link could not be imported. `job` is the queue row, `code` the error code. */
export const notifyImportFailed = (job, code) =>
  show({
    title: "לא הצלחנו לשמור את המתכון",
    body: `${errorFor(code).title}. אפשר לנסות שוב או להוסיף אותו ידנית.`,
    data: { kind: "import", jobId: job.id },
    categoryIdentifier: FAILED_CATEGORY,
  });

/** The shared link was already saved as `recipe` ({ id, title }); nothing new was saved. */
export const notifyAlreadySaved = (recipe) =>
  show({
    title: "המתכון כבר אצלכם",
    body: `״${recipe.title}״ כבר שמור בספר המתכונים, לא נשמר עותק נוסף.`,
    data: { kind: "import", recipeId: recipe.id },
  });

// For tests: forget that the channel and category were set up.
export const _resetImportAlerts = () => {
  setupDone = false;
};
