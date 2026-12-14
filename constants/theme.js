import { Platform } from "react-native";

export const F = {
  display500: "Heebo_500Medium",
  display700: "Heebo_700Bold",
  display900: "Heebo_900Black",
  body: "Heebo_400Regular",
  medium: "Heebo_500Medium",
  semi: "Heebo_600SemiBold",
  bold: "Heebo_700Bold",
  light: "Heebo_300Light",
  // System monospace for ids and codes (iOS has no font named "monospace").
  mono: Platform.OS === "ios" ? "Menlo" : "monospace",
};

export const SCREEN_PAD = 20;

// Bottom space screens reserve so content scrolls under the floating tab bar (bar 64 + gap 10 + home indicator).
export const TAB_BAR_SPACE = 110;

// The floating tab bar sits `insets.bottom + 10` above the screen bottom and is 64 tall (see MyTabs): content and floating
// controls clear it by this much (+16 margin).
// (The safe-area module is required lazily so pure-logic modules that only need colours can import this file in plain node tests.)
export const useTabBarSpace = () => require("react-native-safe-area-context").useSafeAreaInsets().bottom + 10 + 64 + 16;

// ---- Colour system: "Sea & Lemon" ----
// PALETTE is the only place with raw colour values. Everything else (screens, components) reads the semantic role
// tokens on G, and a test (themeColors.test.js) fails when a colour literal shows up outside this file.
const PALETTE = {
  teal: "#17656D",
  tealDeep: "#0F4C53",
  tealSoft: "#DCEBEA",
  tealFaint: "#EAF3F2",
  tealLight: "#5FB3AE", // teal that reads on the deep-sea cooking background
  lemon: "#F2C94C",
  lemonSoft: "#FBF1CF",
  lemonDeep: "#6B5410",
  ink: "#1F2627",
  paper: "#F6F7F3",
  white: "#FFFFFF",
  black: "#000000",
  sea: "#0D2326",
  slate: "#6E7E7C", // neutral fills
  glassSolid: "#FBFCFA", // glass fallback when Reduce Transparency is on
  lanes: ["#F2C94C", "#7FB8E8", "#5FB3AE", "#F2A48F", "#C9A7E8", "#A5D17F"],
  seaMist: "#B7C9C8",
  red: "#C4553A",
  redDeep: "#9A3A25",
  redSoft: "#FBF1EE",
  redLine: "#E3C4BA",
  amber: "#A0612A",
  amberSoft: "#F6EAD9",
  amberDeep: "#6B4318",
  blue: "#1F4F6E",
  blueSoft: "#DFE8EF",
  badge: "#D8452B",
  switchOff: "#787880",
  sepia: "#F0DCC0",
  sepiaLine: "#B98F63",
  sepiaSoft: "#FBF4E8",
  heroA: "#2E5A5E",
  heroB: "#1B3A3E",
  heroC: "#0F2427",
  gray: "#8E918B",
};

// "#rrggbb" + alpha -> "rgba(r,g,b,a)" (the one place that builds rgba strings).
export const withAlpha = (hex, a) => {
  const h = String(hex).replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};
const ink = (a) => withAlpha(PALETTE.ink, a);
const white = (a) => withAlpha(PALETTE.white, a);

export const G = {
  // brand
  primary: PALETTE.teal,
  primaryPressed: PALETTE.tealDeep,
  primarySoft: PALETTE.tealSoft,
  primaryFaint: PALETTE.tealFaint,
  onPrimary: PALETTE.white,
  accent: PALETTE.lemon,
  accentSoft: PALETTE.lemonSoft,
  onAccent: PALETTE.ink,
  // surfaces and text
  bg: PALETTE.paper,
  surface: PALETTE.white,
  white: PALETTE.white,
  label: PALETTE.ink,
  label2: ink(0.66),
  label2Strong: ink(0.78),
  label3: ink(0.55),
  sep: ink(0.09),
  sepStrong: ink(0.18),
  fill: withAlpha(PALETTE.slate, 0.12),
  fillStrong: withAlpha(PALETTE.slate, 0.2),
  // states
  success: PALETTE.teal,
  danger: PALETTE.red,
  dangerFg: PALETTE.redDeep,
  dangerSoft: PALETTE.redSoft,
  dangerLine: PALETTE.redLine,
  badge: PALETTE.badge,
  warnBg: PALETTE.amberSoft,
  warnFg: PALETTE.amberDeep,
  warnText: PALETTE.amber,
  freezeBg: PALETTE.blueSoft,
  freezeFg: PALETTE.blue,
  flaggedBg: PALETTE.sepiaSoft,
  flaggedChip: PALETTE.sepia,
  flaggedLine: PALETTE.sepiaLine,
  switchOff: withAlpha(PALETTE.switchOff, 0.32),
  // overlays and shadows
  scrim: withAlpha(PALETTE.sea, 0.32),
  scrimStrong: withAlpha(PALETTE.ink, 0.75),
  shadow: PALETTE.black,
  imageShade: [withAlpha(PALETTE.black, 0.45), withAlpha(PALETTE.black, 0), withAlpha(PALETTE.black, 0), withAlpha(PALETTE.black, 0.5)],
  heroGradient: [PALETTE.heroA, PALETTE.heroB, PALETTE.heroC],
  paperFade: [withAlpha(PALETTE.paper, 0), PALETTE.paper],
  surfaceFade: [withAlpha(PALETTE.white, 0), withAlpha(PALETTE.white, 0.96)],
  surfaceGlass: withAlpha(PALETTE.white, 0.92),
  // on photos / dark surfaces
  onImage: PALETTE.white,
  onImage2: white(0.85),
  onImage3: white(0.9),
  onImageLine: white(0.28),
  // cooking mode: deep sea
  cookBg: PALETTE.sea,
  cookFg: PALETTE.paper,
  cookMuted: PALETTE.seaMist,
  cookStep: PALETTE.tealLight, // step counter
  cookNow: PALETTE.lemon, // "current" highlights
  cookPartFill: withAlpha(PALETTE.lemon, 0.16), // behind the part's name ("לגנאש") in cooking mode
  cookWarn: PALETTE.lemon,
  cookGlowA: PALETTE.tealLight, // ambient glow (teal / lemon)
  cookGlowB: PALETTE.lemon,
  onDark: PALETTE.white,
  onDark2: white(0.85),
  onDark3: white(0.65),
  onDarkMuted: white(0.6),
  onDarkFaint: white(0.55),
  darkFill: white(0.1),
  darkFill2: white(0.14),
  darkFill3: white(0.18),
  darkFillFaint: white(0.06),
  darkFillSoft: white(0.08),
  darkFillSwitch: white(0.22),
  darkLine: white(0.12),
  darkLineSoft: white(0.08),
  tagBg: withAlpha(PALETTE.lemon, 0.15),
  // lane badges (one per recipe in a cook-together session)
  lanes: PALETTE.lanes,
  // glass fills (two-stop gradient, top-left to bottom-right) and borders per variant
  light: { fill: [white(0.78), white(0.55)], border: white(0.9), blur: 50, tint: "light" },
  // nav bar and nutrition card: light glass that is much more opaque
  bar: { fill: [white(0.94), white(0.9)], border: white(0.9), blur: 50, tint: "light" },
  // sheets are nearly opaque so what is behind them does not show through as a blur
  sheet: { fill: [white(0.95), white(0.94)], border: white(0.9), blur: 50, tint: "light" },
  clear: { fill: [white(0.42), white(0.14)], border: white(0.5), blur: 30, tint: "light" },
  darkGlass: { fill: [white(0.16), white(0.05)], border: white(0.18), blur: 40, tint: "dark" },
  tint: { fill: [withAlpha(PALETTE.teal, 0.94), withAlpha(PALETTE.tealDeep, 0.9)], border: white(0.35), blur: 20, tint: "light" },
  // what Glass falls back to when Reduce Transparency is on
  // clear and darkGlass sit under white text, so their solid fallbacks are dark
  solid: { light: PALETTE.glassSolid, bar: PALETTE.glassSolid, sheet: PALETTE.glassSolid, clear: PALETTE.sea, dark: PALETTE.sea, darkGlass: PALETTE.sea, tint: PALETTE.teal },
  // restrained: one soft-teal chip for every menu icon
  menuIcons: {
    link: { bg: PALETTE.tealSoft, fg: PALETTE.teal },
    camera: { bg: PALETTE.tealSoft, fg: PALETTE.teal },
    pencil: { bg: PALETTE.tealSoft, fg: PALETTE.teal },
    file: { bg: PALETTE.tealSoft, fg: PALETTE.teal },
  },
  tabInactive: ink(0.62),
  tabOn: ink(0.07),
  coveredFill: withAlpha(PALETTE.teal, 0.16),
  hairlineDot: ink(0.18),
  grabber: ink(0.2),
};

// Platform shadows (the colour comes from G.shadow).
const pick = (o) => (Platform && typeof Platform.select === "function" ? Platform.select(o) : o.default);
export const SHADOWS = {
  sm: pick({
    web: { boxShadow: `0 1px 3px ${withAlpha(PALETTE.black, 0.08)}` },
    default: { shadowColor: G.shadow, shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 3, elevation: 1 },
  }),
  md: pick({
    web: { boxShadow: `0 2px 8px ${withAlpha(PALETTE.black, 0.08)}` },
    default: { shadowColor: G.shadow, shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 2 },
  }),
  lg: pick({
    web: { boxShadow: `0 8px 28px ${withAlpha(PALETTE.black, 0.16)}, 0 1px 3px ${withAlpha(PALETTE.black, 0.08)}` },
    default: { shadowColor: G.shadow, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.16, shadowRadius: 18, elevation: 6 },
  }),
  dark: pick({
    web: { boxShadow: `0 10px 30px ${withAlpha(PALETTE.black, 0.4)}, inset 0 -1px 1px ${withAlpha(PALETTE.black, 0.1)}` },
    default: { shadowColor: G.shadow, shadowOpacity: 0.4, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  }),
  knob: { shadowColor: G.shadow, shadowOpacity: 0.25, shadowRadius: 3, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
};

// Corner radii (concentric with the device corners).
export const R = { tabBar: 32, sheet: 44, card: 26, row: 22, image: 18, button: 22, menu: 30 };

// Type styles (Heebo). Hierarchy by weight, not many sizes.
// `textAlign` for <Text> at the start of a Hebrew line (the right side). React Native swaps left and right in a
// right-to-left layout, the web does not. A TextInput is not swapped: there "right" is right everywhere.
export const ALIGN_START = pick({ web: "right", default: "left" });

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
