import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Modal,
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
import { F, G, R, SHADOWS, SPRING } from "../../constants/theme";
import { ToastOutlet, useSheetDrag, useToastInModal } from "./kit";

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

const SHADOW = SHADOWS.lg;

// Style keys that shape the content box. They go on the inner view: on the frame they would only inset the
// children, and on the phone the blur/gradient layers then showed up inside the content box alone.
const CONTENT_KEY = /^(padding.*|gap|rowGap|columnGap|flexDirection|flexWrap|alignItems|alignContent|justifyContent)$/;
export function splitGlassStyle(style) {
  const flat = StyleSheet.flatten(style) || {};
  const frame = {};
  const content = {};
  Object.keys(flat).forEach((k) => (CONTENT_KEY.test(k) ? content : frame)[k] = flat[k]);
  return { frame, content };
}

// How an inner view fills the frame around it (frame styles in, { frame, inner } additions out).
// Never `flexGrow: 1` in a frame whose height is left open: React Native then stretches it over all the free height while
// it measures (Yoga's StretchFlexBasis), so a 44pt button becomes screen-tall and pushes the page off the screen.
export function fillFrame(style) {
  const has = (k) => style[k] !== undefined && style[k] !== null;
  // The width is given: lay the frame out as a row, so the inner view grows sideways and stretches down to the real height.
  if (has("flex") || has("flexGrow") || has("width")) return { frame: { flexDirection: "row" }, inner: { flexGrow: 1, flexShrink: 1 } };
  if (has("height")) return { frame: null, inner: { flexGrow: 1, flexShrink: 1 } };
  return { frame: null, inner: { flexShrink: 1, ...(has("minHeight") && { minHeight: style.minHeight }) } };
}

// Floating glass surface: blur + translucent gradient + bright border + shadow; solid when transparency is reduced.
// The frame carries only frame styles; padding and child layout go to an inner view (see splitGlassStyle).
export function Glass({ variant = "light", radius = R.card, style, children, testID, ...rest }) {
  // Android's BlurView draws no blur by default, so the translucent fill would just let the page show through: use the solid fallback there too.
  const solid = useSolidGlass();
  const spec = variant === "dark" ? G.darkGlass : G[variant] || G.light;
  const { frame: frameStyle, content } = splitGlassStyle(style);
  const fill = fillFrame(frameStyle);
  const frame = [{ borderRadius: radius }, SHADOW, fill.frame, frameStyle];
  const inner = <View testID="glass-content" style={[fill.inner, content]}>{children}</View>;
  if (solid) {
    return (
      <View
        testID={testID}
        {...rest}
        style={[frame, { backgroundColor: G.solid[variant] || G.solid.light, borderWidth: 1, borderColor: spec.border }]}
      >
        {inner}
      </View>
    );
  }
  return (
    <View testID={testID} {...rest} style={frame}>
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]} pointerEvents="none">
        <BlurView intensity={spec.blur} tint={spec.tint} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={spec.fill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      </View>
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: radius, borderWidth: 1, borderColor: spec.border }]}
      />
      {inner}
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
  const fill = fillFrame(outer);
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={[fill.frame, outer]}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
    >
      <Animated.View testID="pressable-scale-inner" style={[fill.inner, inner, { transform: [{ scale }] }]}>
        {children}
      </Animated.View>
    </Pressable>
  );
}

const SIZES = { sm: 36, md: 44, lg: 52 };

// Glass circle (icon only) or capsule (label, optional icon) button.
export function GlassButton({ icon, label, variant = "light", size = "md", onPress, style, accessibilityLabel, ...rest }) {
  const solid = useSolidGlass();
  const h = SIZES[size] || SIZES.md;
  // the solid fallback of "clear" is dark, so when Glass is solid it takes light content too
  const dark = variant === "dark" || variant === "tint" || (variant === "clear" && solid);
  const color = dark ? G.onDark : G.label;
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

// Floating bottom sheet (inset 8, radius 44) over a dim scrim. Only a drag that starts in its top strip (grabber row, see
// useSheetDrag) moves it, so scrolling the content never closes it: the sheet follows the finger, release projects velocity to close or snap back.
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

  const { panHandlers, onFrameLayout } = useSheetDrag({
    y,
    onClose,
    native,
    visibleRef,
    shouldClose: (g) => Math.max(0, g.dy) + project(g.vy * 1000) > 160,
  });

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
        onLayout={onFrameLayout}
      >
        <Glass
          variant="sheet"
          radius={R.sheet}
          style={[styles.sheet, style, { maxHeight: H - insets.top - gap - 8 }]}
        >
          <View testID="sheet-drag" collapsable={false} style={styles.dragArea} {...panHandlers}>
            <View style={styles.grabZone}>
              <View style={styles.grabber} />
            </View>
            {children}
          </View>
        </Glass>
      </Animated.View>
      <ToastOutlet inModal />
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetWrap: { position: "absolute", left: 8, right: 8, bottom: 8 },
  sheet: { paddingTop: 0, paddingHorizontal: 16, paddingBottom: 16 },
  // grows too: a sheet with a fixed height gives its content the room (a `flex: 1` child would collapse to 0 otherwise)
  dragArea: { flexGrow: 1, flexShrink: 1 },
  // room around the grabber (full width, 28pt tall); the whole top strip is draggable, see useSheetDrag
  grabZone: { height: 28, marginHorizontal: -16, alignItems: "center", justifyContent: "center" },
  grabber: { width: 36, height: 5, borderRadius: 3, backgroundColor: G.grabber },
});
