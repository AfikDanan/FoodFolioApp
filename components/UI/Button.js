import React from "react";
import { ActivityIndicator, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { F, G } from "../../constants/theme";
import { PressableScale } from "./glass";

// The one app button. Variants pick the colours, sizes pick the shape.
//   primary   teal fill, white text (the main action of a screen)
//   secondary soft-teal fill, teal text
//   ghost     text only, teal ("plain" is the same)
//   danger    soft red fill, red text
//   onDark    lemon fill, ink text (main action on the dark cooking screens)
//   onDarkSoft translucent fill, white text (secondary action on dark or teal surfaces)
//   onDarkPlain text only, translucent white
const VARIANTS = {
  primary: { bg: G.primary, pressed: G.primaryPressed, fg: G.onPrimary },
  secondary: { bg: G.primarySoft, fg: G.primary },
  ghost: { bg: "transparent", fg: G.primary },
  danger: { bg: G.dangerSoft, fg: G.dangerFg, border: G.dangerLine },
  onDark: { bg: G.accent, fg: G.onAccent },
  onDarkSoft: { bg: G.darkFill, fg: G.onDark },
  onDarkPlain: { bg: "transparent", fg: G.onDark3 },
};
VARIANTS.plain = VARIANTS.ghost;

// md: 52px capsule, sm: 36px pill.
const SIZES = {
  md: { height: 52, radius: 26, font: 17, icon: 20, pad: 24, gap: 8 },
  sm: { height: 36, radius: 18, font: 14, icon: 16, pad: 14, gap: 6 },
};

export const BUTTON_VARIANTS = Object.keys(VARIANTS);

export default function Button({
  title,
  icon,
  onPress,
  variant = "primary",
  size = "md",
  disabled,
  loading,
  style,
  testID,
  accessibilityLabel,
  ...rest
}) {
  const v = VARIANTS[variant] || VARIANTS.primary;
  const s = SIZES[size] || SIZES.md;
  const ghost = v.bg === "transparent";
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      {...rest}
      style={[
        { height: s.height },
        {
          borderRadius: s.radius,
          backgroundColor: v.bg,
          paddingHorizontal: ghost ? 8 : s.pad,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: s.gap,
          opacity: disabled ? 0.4 : 1,
        },
        v.border ? { borderWidth: 1, borderColor: v.border } : null,
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={v.fg} /> : null}
      {icon && !loading ? <Ionicons name={icon} size={s.icon} color={v.fg} /> : null}
      {title ? (
        <Text style={{ fontFamily: F.semi, fontSize: s.font, color: v.fg }} numberOfLines={1}>
          {title}
        </Text>
      ) : null}
    </PressableScale>
  );
}

export { Button };
