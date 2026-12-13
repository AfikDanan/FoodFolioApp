import { useEffect } from "react";
import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { listJobs, removeJob, retryJob } from "../util/importQueue";
import { routeImportResponse } from "../util/notificationRoutes";

const jobs = { listJobs, removeJob, retryJob };

// Listens for taps on notifications (also the one that opened the app) once the navigator is ready.
export default function NotificationRouter({ ready, nav }) {
  useEffect(() => {
    if (!ready || Platform.OS === "web") return undefined;
    const route = (response) =>
      routeImportResponse(response, { nav, jobs })
        .then((isImport) => {
          // The OS keeps the last tapped notification across cold starts; forget it so it does not re-open next launch.
          if (isImport) return Notifications.clearLastNotificationResponseAsync?.();
          return undefined;
        })
        .catch((e) => console.warn("Notification route failed:", e));
    const sub = Notifications.addNotificationResponseReceivedListener?.(route);
    Notifications.getLastNotificationResponseAsync?.()
      .then((r) => r && route(r))
      .catch(() => {});
    return () => sub?.remove?.();
  }, [ready, nav]);
  return null;
}
