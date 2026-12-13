import * as Notifications from "expo-notifications";

/** True when notifications are allowed; asks once more when the system still lets us. */
export async function hasPermission() {
  let p = await Notifications.getPermissionsAsync();
  if (!p.granted && p.canAskAgain !== false) p = await Notifications.requestPermissionsAsync();
  return !!p.granted;
}
