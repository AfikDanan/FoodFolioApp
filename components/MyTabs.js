import React, { useEffect, useRef, useState } from "react";
import { Animated, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { BlurView } from "expo-blur";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import HomeScreen from "../screens/HomeScreen";
import AllRecipesScreen from "../screens/AllRecipesScreen";
import MealPlanningScreen from "../screens/MealPlanningScreen";
import ShoppingListScreen from "../screens/ShoppingListScreen";
import { useUncheckedCount } from "../util/shopping";
import { ALIGN_START, F, G, R, SPRING } from "../constants/theme";
import { Glass, PressableScale, useReducedMotion, useSolidGlass, ltrProps, ltrStyle, rtlProps, rtlStyle } from "./UI/glass";
import { useSheetDrag } from "./UI/kit";

const Tab = createBottomTabNavigator();

// Re-exported for compatibility; it lives in the theme so screens need not import this file (which imports them).
export { TAB_BAR_SPACE } from "../constants/theme";

const BAR_H = 64;
const SIDE = 16;
const MENU_W = 270;
const MENU_H = 4 * 54 + 16; // four rows + padding, used for the corner-anchored scale

const TABS = {
  "Home Screen": { label: "היום", icon: "home" },
  "All Recipes": { label: "מתכונים", icon: "book" },
  "Meal Plan": { label: "תכנון", icon: "calendar" },
  "Shopping List": { label: "קניות", icon: "cart" },
};
// Visual order, right to left (Hebrew): היום first. The row is forced LTR (on native and web) so we list it reversed.
const ORDER = ["Home Screen", "All Recipes", "Meal Plan", "Shopping List"];

// Entries of the + menu; each opens AddRecipe with the matching `start` mode.
export const ADD_ITEMS = [
  { start: "link", title: "מקישור", sub: "אתר, אינסטגרם, טיקטוק", icon: "link-outline", tone: G.menuIcons.link },
  { start: "screenshot", title: "מצילום מסך", sub: "או תמונה של מתכון", icon: "camera-outline", tone: G.menuIcons.camera },
  { start: "manual", title: "כתיבה ידנית", icon: "pencil-outline", tone: G.menuIcons.pencil },
  { start: "pdf", title: "מקובץ PDF", icon: "document-outline", tone: G.menuIcons.file },
];

// The green glass + circle; shows ✕ while the menu is open.
function PlusButton({ open, onPress }) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel={open ? "סגירה" : "הוספת מתכון"} testID="add-button">
      <Glass
        variant={open ? "light" : "tint"}
        radius={BAR_H / 2}
        style={{ width: BAR_H, height: BAR_H, alignItems: "center", justifyContent: "center" }}
      >
        <Ionicons name={open ? "close" : "add"} size={32} color={open ? G.label : G.white} />
      </Glass>
    </PressableScale>
  );
}

// Anchored glass menu that grows from the + button's corner (scale + fade, spring); scrim dims and blurs the page.
export function AddMenu({ visible, onClose, navigation, bottom }) {
  const reduced = useReducedMotion();
  const solid = useSolidGlass(); // no blur under Reduce Transparency (or on Android, which draws none)
  const p = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const native = Platform.OS !== "web";
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const y = useRef(new Animated.Value(0)).current; // the finger's drag down (see useSheetDrag)
  const { panHandlers, dragRef } = useSheetDrag({
    y,
    onClose,
    native,
    visibleRef,
    shouldClose: (g) => g.dy > 100 || g.vy > 1,
  });
  const pending = useRef(null); // the chosen way of adding, navigated to after the fade-out

  useEffect(() => {
    if (visible) {
      pending.current = null;
      y.setValue(0);
      setMounted(true);
      if (reduced) Animated.timing(p, { toValue: 1, duration: SPRING.fade, useNativeDriver: native }).start();
      else Animated.spring(p, { toValue: 1, ...SPRING.menu, useNativeDriver: native }).start();
    } else if (mounted) {
      const done = ({ finished }) => {
        // an interrupted fade still unmounts unless the menu was reopened meanwhile
        if (!finished && visibleRef.current) return;
        setMounted(false);
        // navigate only once the menu (and its Modal) is gone, so a system picker opened by the next screen is not dismissed with it
        const start = pending.current;
        pending.current = null;
        if (start) navigation.navigate("AddRecipe", { start, at: Date.now() });
      };
      if (reduced) {
        p.setValue(0);
        done({ finished: true });
      } else Animated.timing(p, { toValue: 0, duration: SPRING.fade, useNativeDriver: native }).start(done);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

  const go = (start) => {
    pending.current = start;
    onClose();
  };

  if (!mounted) return null;
  // scale around the bottom-left corner (where the + sits): translate to cancel the centre-based scale
  const s = p.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  const tx = p.interpolate({ inputRange: [0, 1], outputRange: [-(MENU_W / 2) * 0.6, 0] });
  const ty = p.interpolate({ inputRange: [0, 1], outputRange: [(MENU_H / 2) * 0.6, 0] });
  const menuStyle = reduced ? { opacity: p } : { opacity: p, transform: [{ translateY: y }, { translateX: tx }, { translateY: ty }, { scale: s }] };

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: p }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="סגירה">
          {!solid && <BlurView intensity={20} tint="default" style={StyleSheet.absoluteFill} />}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: G.scrim }]} />
        </Pressable>
      </Animated.View>
      {/* full-screen LTR layer: `left` in a native RTL root means "start", so the menu would flip to the right of the + */}
      <View {...ltrProps} style={[StyleSheet.absoluteFill, ltrStyle]} pointerEvents="box-none">
        <Animated.View style={[styles.menu, { bottom: bottom + BAR_H + 10 }, menuStyle]} testID="add-menu">
          <Glass variant="bar" radius={R.menu} style={{ width: MENU_W, padding: 8 }}>
            <View ref={dragRef} collapsable={false} testID="add-menu-drag" {...panHandlers}>
            {ADD_ITEMS.map((it, i) => (
              <PressableScale key={it.start} onPress={() => go(it.start)} accessibilityLabel={it.title} testID={`add-${it.start}`}>
                <View {...rtlProps} style={[styles.item, i > 0 && styles.itemSep, rtlStyle]}>
                  <View style={[styles.itemIcon, { backgroundColor: it.tone.bg }]}>
                    <Ionicons name={it.icon} size={19} color={it.tone.fg} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.itemTitle}>{it.title}</Text>
                    {it.sub ? <Text style={styles.itemSub}>{it.sub}</Text> : null}
                  </View>
                </View>
              </PressableScale>
            ))}
            </View>
          </Glass>
        </Animated.View>
      </View>
      <View {...ltrProps} style={[styles.wrap, ltrStyle, { bottom }]} pointerEvents="box-none">
        <PlusButton open onPress={onClose} />
      </View>
    </Modal>
  );
}

// One tab in the capsule; the selected one gets a soft inner capsule and the accent colour.
function TabItem({ name, focused, badge, onPress }) {
  const meta = TABS[name];
  const color = focused ? G.primary : G.tabInactive;
  return (
    <PressableScale onPress={onPress} accessibilityRole="tab" accessibilityState={{ selected: focused }} accessibilityLabel={meta.label}>
      <View style={styles.tab}>
        {/* a view of its own: Android draws square corners when a background is added to a view already on screen */}
        {focused && <View style={[StyleSheet.absoluteFill, styles.tabOn]} />}
        <View>
          <Ionicons name={focused ? meta.icon : `${meta.icon}-outline`} size={25} color={color} />
          {badge > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          )}
        </View>
        <Text style={[styles.label, { color }]}>{meta.label}</Text>
      </View>
    </PressableScale>
  );
}

// Floats over the scenes, so content runs under it. It must cover its own height: Android hides from TalkBack anything
// outside its parent's box, so in a zero-height root the tabs and + could not be reached at all.
function TabBar({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const unchecked = useUncheckedCount();
  const [menu, setMenu] = useState(false);
  const bottom = insets.bottom + 10;
  const focusedName = state.routes[state.index]?.name;

  const press = (name) => {
    const route = state.routes.find((r) => r.name === name);
    if (!route) return;
    const event = navigation.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (focusedName !== name && !event.defaultPrevented) navigation.navigate(name);
  };

  return (
    <View style={[styles.root, { height: bottom + BAR_H }]} pointerEvents="box-none" testID="tab-bar">
      <View {...ltrProps} style={[styles.wrap, ltrStyle, { bottom }]} pointerEvents="box-none">
        <PlusButton open={menu} onPress={() => setMenu(true)} />
        <Glass variant="bar" radius={R.tabBar} style={[styles.bar, ltrStyle]} {...ltrProps}>
          {[...ORDER].reverse().map((name) => (
            <TabItem
              key={name}
              name={name}
              focused={focusedName === name}
              badge={name === "Shopping List" ? unchecked : 0}
              onPress={() => press(name)}
            />
          ))}
        </Glass>
      </View>
      <AddMenu visible={menu} onClose={() => setMenu(false)} navigation={navigation} bottom={bottom} />
    </View>
  );
}

function Placeholder() {
  return null;
}

function MyTabs() {
  return (
    <Tab.Navigator
      backBehavior="initialRoute"
      initialRouteName="Home Screen"
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: G.bg } }}
    >
      <Tab.Screen name="Home Screen" component={HomeScreen} />
      <Tab.Screen name="All Recipes" component={AllRecipesScreen} />
      <Tab.Screen name="Add" component={Placeholder} />
      <Tab.Screen name="Meal Plan" component={MealPlanningScreen} />
      <Tab.Screen name="Shopping List" component={ShoppingListScreen} />
    </Tab.Navigator>
  );
}

export default MyTabs;

const styles = StyleSheet.create({
  root: { position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 10 },
  // LTR row on purpose: + on the left, capsule on the right, whatever the app's RTL setting
  wrap: { position: "absolute", left: SIDE, right: SIDE, flexDirection: "row", alignItems: "center", gap: 10 },
  bar: { flex: 1, height: BAR_H, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingHorizontal: 6 },
  tab: { width: 68, height: 54, alignItems: "center", justifyContent: "center", gap: 1 },
  tabOn: { borderRadius: 27, backgroundColor: G.tabOn },
  label: { fontFamily: F.semi, fontSize: 10.5 },
  badge: {
    position: "absolute",
    top: -5,
    right: -9,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: G.badge,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: G.white, fontFamily: F.bold, fontSize: 11 },
  menu: { position: "absolute", left: SIDE },
  item: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 54, paddingHorizontal: 8 },
  itemSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: G.sep },
  itemIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  itemTitle: { fontFamily: F.semi, fontSize: 17, color: G.label, textAlign: ALIGN_START },
  itemSub: { fontFamily: F.body, fontSize: 13, color: G.label2, textAlign: ALIGN_START },
});
