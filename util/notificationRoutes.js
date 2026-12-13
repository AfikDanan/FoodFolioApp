import { StackActions } from "@react-navigation/native";

// What a tap on an import notification does (the notification itself: util/importAlerts.js).
export const DEFAULT_ACTION = "expo.modules.notifications.actions.DEFAULT";

const responseKey = (r) =>
  `${r?.notification?.request?.identifier}|${r?.actionIdentifier}|${r?.notification?.date ?? ""}`;

const handled = new Set();

/**
 * Opens what the notification is about. `nav` is the navigation container ref; `jobs` are { listJobs, retryJob, removeJob }.
 * Each response is handled once, even when both the listener and the "last response" lookup deliver it.
 * Resolves whether it was an import notification.
 */
export async function routeImportResponse(response, { nav, jobs }) {
  const data = response?.notification?.request?.content?.data;
  if (data?.kind !== "import") return false;
  const key = responseKey(response);
  if (handled.has(key)) return true;
  handled.add(key);

  const at = Date.now();
  const home = (params) => nav.dispatch(StackActions.popTo("Home", params));
  if (data.recipeId != null) {
    nav.navigate("RecipeDisplay", { recipeId: data.recipeId });
    return true;
  }
  if (data.jobId == null) return true;
  const action = response.actionIdentifier;
  if (action === "retry") {
    await jobs.retryJob(data.jobId);
    home({});
  } else if (action === "manual") {
    const job = (await jobs.listJobs()).find((j) => j.id === data.jobId);
    if (job) {
      nav.navigate("AddRecipe", { start: "link", prefill: { url: job.url, text: job.text || "" }, at });
      await jobs.removeJob(job.id);
    } else home({});
  } else {
    // a plain tap: Home opens the failed-import sheet
    home({ screen: "Home Screen", params: { importJob: data.jobId, at } });
  }
  return true;
}

// For tests.
export const _resetRoutes = () => handled.clear();
