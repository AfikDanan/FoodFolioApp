// The accessibility settings of the phone, as hooks.
import { useEffect, useState } from "react";
import { AccessibilityInfo, Platform } from "react-native";

// Subscribes to one AccessibilityInfo setting (initial value + change events).
function useA11yFlag(getter, eventName) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    const read = AccessibilityInfo[getter];
    if (typeof read === "function") {
      Promise.resolve(read.call(AccessibilityInfo)).then((v) => alive && setOn(!!v)).catch(() => {});
    }
    const sub = AccessibilityInfo.addEventListener?.(eventName, (v) => setOn(!!v));
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, [getter, eventName]);
  return on;
}

// True when the user asked the OS to reduce motion.
export const useReducedMotion = () => useA11yFlag("isReduceMotionEnabled", "reduceMotionChanged");

// True when the user asked the OS to reduce transparency (iOS).
export const useReducedTransparency = () =>
  useA11yFlag("isReduceTransparencyEnabled", "reduceTransparencyChanged");

// True when Glass draws its solid fallback: Reduce Transparency is on, or the platform has no real blur (Android).
export function useSolidGlass() {
  const reduced = useReducedTransparency();
  return reduced || Platform.OS === "android";
}
