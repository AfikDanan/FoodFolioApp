import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";

// modules/foodfolio-app-task: Android only, and only in a build that includes it (not Expo Go, web or tests).
let native;
try {
  native = Platform.OS === "android" ? requireOptionalNativeModule("FoodFolioAppTask") : null;
} catch (e) {
  native = null;
}

/** True when this build can send the app to the back. */
export const canMoveToBack = () => !!native?.moveToBack;

/** Sends the app to the background, returning to the app the person came from. Returns whether it did. */
export function moveToBack() {
  try {
    return !!native?.moveToBack?.();
  } catch (e) {
    return false;
  }
}
