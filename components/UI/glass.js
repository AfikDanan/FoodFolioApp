import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { F, G, R, SPRING } from "../../constants/theme";
import { ToastOutlet, useToastInModal } from "./kit";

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

const SHADOW = Platform.select({
  web: { boxShadow: "0 8px 28px rgba(0,0,0,0.16), 0 1px 3px rgba(0,0,0,0.08)" },
  default: {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 6,
  },
});

// Floating glass surface: blur + translucent gradient + bright border + shadow; solid when transparency is reduced.
export function Glass({ variant = "light", radius = R.card, style, children, testID, ...rest }) {
  const reduced = useReducedTransparency();
  const spec = variant === "dark" ? G.darkGlass : G[variant] || G.light;
  // On native, a shadow on a View with no background follows the alpha of every child; a near-invisible fill
  // makes iOS use the rounded bounds instead.
  const shadowBase = Platform.OS === "web" ? null : { backgroundColor: "rgba(255,255,255,0.01)" };
  const frame = [{ borderRadius: radius }, SHADOW, style];
  if (reduced) {
    return (
      <View
        testID={testID}
        {...rest}
        style={[frame, { backgroundColor: G.solid[variant] || G.solid.light, borderWidth: 1, borderColor: spec.border }]}
      >
        {children}
      </View>
    );
  }
  return (
    <View testID={testID} {...rest} style={[shadowBase, ...frame]}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]} pointerEvents="none">
        <BlurView intensity={spec.blur} tint={spec.tint} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={spec.fill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      </View>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: spec.border }]}
      />
      {children}
    </View>
  );
}

// Forced left-to-right layout inside the RTL app. React Native ignores `dir` on native (but honours the
// `direction` style there), while react-native-web warns about a `direction` style and honours `dir`.
// Spread `ltrProps` on the element and put `ltrStyle` in its style.
export const ltrProps = Platform.OS === "web" ? { dir: "ltr" } : {};
export const ltrStyle = Platform.OS === "web" ? null : { direction: "ltr" };

export const rtlProps = Platform.OS === "web" ? { dir: "rtl" } : {};
export const rtlStyle = Platform.OS === "web" ? null : { direction: "rtl" };

// Style keys that place the control in its parent: they belong on the outer Pressable, so `flex: 1`,
// margins, widths and absolute positions work. Everything else (looks) stays on the scaled inner view.
const LAYOUT_KEY = /^(flex|flexGrow|flexShrink|flexBasis|alignSelf|margin.*|width|minWidth|maxWidth|height|minHeight|maxHeight|position|top|left|right|bottom|start|end|zIndex)$/;
export function splitLayoutStyle(style) {
  const flat = StyleSheet.flatten(style) || {};
  const outer = {};
  const inner = {};
  Object.keys(flat).forEach((k) => (LAYOUT_KEY.test(k) ? outer : inner)[k] = flat[k]);
  return { outer, inner };
}

// Pressable that springs to `scaleTo` on press-in (no scaling when Reduce Motion is on).
// Layout props of `style` apply to the Pressable; the rest to the Animated.View that fills it.
export function PressableScale({ onPress, style, scaleTo = 0.96, children, disabled, ...rest }) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v) => {
    if (reduced) return;
    Animated.spring(scale, { toValue: v, ...SPRING.press, useNativeDriver: Platform.OS !== "web" }).start();
  };
  const { outer, inner } = splitLayoutStyle(style);
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={outer}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
    >
      <Animated.View testID="pressable-scale-inner" style={[{ flexGrow: 1 }, inner, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

const SIZES = { sm: 36, md: 44, lg: 52 };

// Glass circle (icon only) or capsule (label, optional icon) button.
export function GlassButton({ icon, label, variant = "light", size = "md", onPress, style, accessibilityLabel, ...rest }) {
  const reduced = useReducedTransparency();
  const h = SIZES[size] || SIZES.md;
  // the solid fallback of "clear" is dark, so with Reduce Transparency on it takes light content too
  const dark = variant === "dark" || variant === "tint" || (variant === "clear" && reduced);
  const color = dark ? "#fff" : G.label;
  const { outer, inner } = splitLayoutStyle(style);
  return (
    <PressableScale onPress={onPress} accessibilityLabel={accessibilityLabel || label} style={outer} {...rest}>
      <Glass
        variant={variant}
        radius={h / 2}
        style={[
          { height: h, minWidth: h, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
          label ? { paddingHorizontal: h * 0.5 } : { width: h },
          inner,
        ]}
      >
        {icon ? <Ionicons name={icon} size={h * 0.45} color={color} /> : null}
        {label ? <Text style={{ fontFamily: F.semi, fontSize: 16, color }}>{label}</Text> : null}
      </Glass>
    </PressableScale>
  );
}

// Projects where a release at `v` (px/s) would come to rest (UIScrollView deceleration).
export const project = (v) => ((v / 1000) * 0.998) / (1 - 0.998);

// Floating bottom sheet (inset 8, radius 44) over a dim scrim. Only the grabber strip drags it (so scrolling the content never
// closes it): the sheet follows the finger, release projects velocity to close or snap back.
export function GlassSheet({ visible, onClose, onClosed, children, style }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height: H } = Dimensions.get("window");
  const y = useRef(new Animated.Value(H)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const native = Platform.OS !== "web";
  useToastInModal(visible); // toasts draw above this Modal only while it is open; during the fade-out the page shows them

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduced) {
        y.setValue(0);
        Animated.timing(fade, { toValue: 1, duration: SPRING.fade, useNativeDriver: native }).start();
      } else {
        y.setValue(H);
        Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: native }).start();
        Animated.timing(fade, { toValue: 1, duration: 220, useNativeDriver: native }).start();
      }
    } else if (mounted) {
      // an interrupted fade still unmounts (an invisible Modal would block touches) unless the sheet was reopened meanwhile
      const done = ({ finished } = {}) => {
        if (!finished && visibleRef.current) return;
        setMounted(false);
      };
      Animated.timing(fade, { toValue: 0, duration: SPRING.fade, useNativeDriver: native }).start(done);
      if (!reduced) Animated.spring(y, { toValue: H, ...SPRING.sheet, useNativeDriver: native }).start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

  // lets callers navigate only once the commit that removed the Modal has run (once per close; never after teardown)
  const wasMounted = useRef(mounted);
  useEffect(() => {
    if (wasMounted.current && !mounted) closedRef.current?.();
    wasMounted.current = mounted;
  }, [mounted]);

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)), // 1:1 with the finger
      onPanResponderRelease: (_, g) => {
        const landing = Math.max(0, g.dy) + project(g.vy * 1000);
        if (landing > 160) closeRef.current?.();
        else Animated.spring(y, { toValue: 0, ...(g.vy > 0.5 ? SPRING.flick : SPRING.sheet), velocity: g.vy, useNativeDriver: native }).start();
      },
    })
  ).current;

  if (!mounted) return null;
  // float above the home indicator; never taller than the space between the status bar and that gap
  const gap = Math.max(8, insets.bottom);
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, backgroundColor: G.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="סגירה" />
      </Animated.View>
      <Animated.View
        style={[styles.sheetWrap, { bottom: gap, transform: [{ translateY: reduced ? 0 : y }], opacity: reduced ? fade : 1 }]}
        pointerEvents="box-none"
      >
        <Glass
          variant="sheet"
          radius={R.sheet}
          style={[styles.sheet, style, { maxHeight: H - insets.top - gap - 8 }]}
        >
          <View style={styles.grabZone} testID="sheet-grab" {...pan.panHandlers}>
            <View style={styles.grabber} />
          </View>
          {children}
        </Glass>
      </Animated.View>
      <ToastOutlet inModal />
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetWrap: { position: "absolute", left: 8, right: 8, bottom: 8 },
  sheet: { paddingTop: 0, paddingHorizontal: 16, paddingBottom: 16 },
  // a generous drag strip around the grabber (full width, 28pt tall)
  grabZone: { height: 28, marginHorizontal: -16, alignItems: "center", justifyContent: "center" },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: "rgba(18,19,16,0.2)" },
});
