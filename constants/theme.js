import { useSafeAreaInsets } from "react-native-safe-area-context";

export const C = {
  paper: "#f5f2eb",
  card: "#fffdf9",
  ink: "#1f221d",
  ink2: "#2b2e28",
  muted: "#6d7067",
  muted2: "#4f5249",
  faint: "#8a8c84",
  faint2: "#a3a59c",
  line: "#e6e1d6",
  line2: "#eee9de",
  line3: "#e0dacd",
  line4: "#d6d0c2",
  chip: "#ece7dc",
  accent: "#2f6b46",
  accentSoft: "#e6ece4",
  accentSofter: "#eef1ea",
  danger: "#c4553a",
  warnBg: "#f6ead9",
  warnFg: "#6b4318",
  warnText: "#a0612a",
  freezeBg: "#dfe8ef",
  freezeFg: "#1f4f6e",
  cookBg: "#171a16",
  cookFg: "#f5f2eb",
  scrim: "rgba(20,22,18,0.4)",
  white: "#ffffff",
};

export const F = {
  display500: "Heebo_500Medium",
  display700: "Heebo_700Bold",
  display900: "Heebo_900Black",
  body: "Heebo_400Regular",
  medium: "Heebo_500Medium",
  semi: "Heebo_600SemiBold",
  bold: "Heebo_700Bold",
  light: "Heebo_300Light",
};

export const SCREEN_PAD = 20;

// Bottom space screens reserve so content scrolls under the floating tab bar (bar 64 + gap 10 + home indicator).
export const TAB_BAR_SPACE = 110;

// The floating tab bar sits `insets.bottom + 10` above the screen bottom and is 64 tall (see MyTabs): content and floating
// controls clear it by this much (+16 margin).
export const useTabBarSpace = () => useSafeAreaInsets().bottom + 10 + 64 + 16;

// ---- Liquid Glass design tokens (AFI-10) ----
// Colours: surfaces, labels, separators and glass fills.
export const G = {
  bg: "#F4F3EF",
  label: "#121310",
  label2: "rgba(18,19,16,0.6)",
  label3: "rgba(18,19,16,0.36)",
  sep: "rgba(18,19,16,0.09)",
  fill: "rgba(118,118,110,0.12)",
  accent: "#2E8B57",
  accentSoft: "rgba(46,139,87,0.12)",
  white: "#FFFFFF",
  dark: "#0B0A08",
  scrim: "rgba(20,20,18,0.28)",
  // glass fills (two-stop gradient, top-left to bottom-right) and borders per variant
  light: { fill: ["rgba(255,255,255,0.78)", "rgba(250,250,247,0.55)"], border: "rgba(255,255,255,0.9)", blur: 50, tint: "light" },
  // nav bar and nutrition card: light glass that is much more opaque
  bar: { fill: ["rgba(255,255,255,0.94)", "rgba(250,250,247,0.9)"], border: "rgba(255,255,255,0.9)", blur: 50, tint: "light" },
  // sheets are nearly opaque so what is behind them does not show through as a blur
  sheet: { fill: ["rgba(255,255,255,0.95)", "rgba(250,250,247,0.94)"], border: "rgba(255,255,255,0.9)", blur: 50, tint: "light" },
  clear: { fill: ["rgba(255,255,255,0.42)", "rgba(255,255,255,0.14)"], border: "rgba(255,255,255,0.5)", blur: 30, tint: "light" },
  darkGlass: { fill: ["rgba(255,255,255,0.16)", "rgba(255,255,255,0.05)"], border: "rgba(255,255,255,0.18)", blur: 40, tint: "dark" },
  tint: { fill: ["rgba(64,170,110,0.92)", "rgba(36,128,78,0.86)"], border: "rgba(255,255,255,0.35)", blur: 20, tint: "light" },
  // what Glass falls back to when Reduce Transparency is on
  // clear and darkGlass sit under white text, so their solid fallbacks are dark
  solid: { light: "#FBFAF7", bar: "#FBFAF7", sheet: "#FBFAF7", clear: "#1E1E1C", dark: "#24231F", darkGlass: "#24231F", tint: "#2E8B57" },
  menuIcons: {
    link: { bg: "rgba(46,139,87,0.12)", fg: "#2E8B57" },
    camera: { bg: "rgba(10,132,255,0.12)", fg: "#0A6FD6" },
    pencil: { bg: "rgba(224,122,46,0.13)", fg: "#C25F18" },
    file: { bg: "rgba(18,19,16,0.07)", fg: "#121310" },
  },
};

// Corner radii (concentric with the device corners).
export const R = { tabBar: 32, sheet: 44, card: 26, row: 22, image: 18, button: 22, menu: 30 };

// Type styles (Heebo). Hierarchy by weight, not many sizes.
export const T = {
  largeTitle: { fontFamily: F.display900, fontSize: 34, letterSpacing: -0.7, color: G.label },
  title3: { fontFamily: F.bold, fontSize: 20, color: G.label },
  body: { fontFamily: F.body, fontSize: 17, color: G.label },
  bodyBold: { fontFamily: F.semi, fontSize: 17, color: G.label },
  subhead: { fontFamily: F.body, fontSize: 15, color: G.label2 },
  footnote: { fontFamily: F.body, fontSize: 13, color: G.label2 },
  caption: { fontFamily: F.semi, fontSize: 13, letterSpacing: 0.1, color: G.label2 },
};

// Animated.spring presets (useNativeDriver is the caller's choice).
export const SPRING = {
  press: { stiffness: 420, damping: 30, mass: 1 }, // critically damped, ~0.3s
  sheet: { stiffness: 260, damping: 28, mass: 1 }, // settle, no bounce
  flick: { stiffness: 260, damping: 19, mass: 1 }, // slight bounce after a flick
  menu: { stiffness: 380, damping: 26, mass: 1 },
  fade: 160, // ms, reduced-motion fades
};
