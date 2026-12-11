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
import { F, G, R, SPRING } from "../../constants/theme";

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
    <View testID={testID} {...rest} style={frame}>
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

// Pressable that springs to `scaleTo` on press-in (no scaling when Reduce Motion is on).
export function PressableScale({ onPress, style, scaleTo = 0.96, children, disabled, ...rest }) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v) => {
    if (reduced) return;
    Animated.spring(scale, { toValue: v, ...SPRING.press, useNativeDriver: Platform.OS !== "web" }).start();
  };
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => to(scaleTo)}
      onPressOut={() => to(1)}
    >
      <Animated.View testID="pressable-scale-inner" style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

const SIZES = { sm: 36, md: 44, lg: 52 };

// Glass circle (icon only) or capsule (label, optional icon) button.
export function GlassButton({ icon, label, variant = "light", size = "md", onPress, style, accessibilityLabel, ...rest }) {
  const h = SIZES[size] || SIZES.md;
  const dark = variant === "dark" || variant === "tint";
  const color = dark ? "#fff" : G.label;
  return (
    <PressableScale onPress={onPress} accessibilityLabel={accessibilityLabel || label} {...rest}>
      <Glass
        variant={variant}
        radius={h / 2}
        style={[
          { height: h, minWidth: h, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 },
          label ? { paddingHorizontal: h * 0.5 } : { width: h },
          style,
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

// Floating bottom sheet (inset 8, radius 44) over a dim scrim: drag follows the finger, release projects velocity to close or snap back.
export function GlassSheet({ visible, onClose, children, style }) {
  const reduced = useReducedMotion();
  const H = Dimensions.get("window").height;
  const y = useRef(new Animated.Value(H)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const native = Platform.OS !== "web";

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
      const done = () => setMounted(false);
      Animated.timing(fade, { toValue: 0, duration: SPRING.fade, useNativeDriver: native }).start(done);
      if (!reduced) Animated.spring(y, { toValue: H, ...SPRING.sheet, useNativeDriver: native }).start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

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
  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, backgroundColor: G.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="סגירה" />
      </Animated.View>
      <Animated.View
        style={[styles.sheetWrap, { transform: [{ translateY: reduced ? 0 : y }], opacity: reduced ? fade : 1 }]}
        pointerEvents="box-none"
        {...pan.panHandlers}
      >
        <Glass variant="light" radius={R.sheet} style={[styles.sheet, style]}>
          <View style={styles.grabber} />
          {children}
        </Glass>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  sheetWrap: { position: "absolute", left: 8, right: 8, bottom: 8 },
  sheet: { paddingTop: 8, paddingHorizontal: 16, paddingBottom: 16, maxHeight: Dimensions.get("window").height * 0.9 },
  grabber: { alignSelf: "center", width: 36, height: 5, borderRadius: 3, backgroundColor: "rgba(18,19,16,0.2)", marginBottom: 10 },
});
