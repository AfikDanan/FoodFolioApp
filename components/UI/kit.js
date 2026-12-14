import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Dimensions,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { F, G, SPRING, useTabBarSpace } from "../../constants/theme";
import getImageSource from "../../util/image";
import { departments } from "../../constants/recipeConstants";
import { hasPhoto, tintFor } from "../../util/recipeUtils";
import { useReducedMotion } from "./a11y";

const MIN_TARGET = 44;
// hitSlop that grows a w x h control to the 44pt minimum touch target without changing how it looks.
const hitSlopFor = (w, h) => {
  const x = Math.max(0, Math.ceil((MIN_TARGET - w) / 2));
  const y = Math.max(0, Math.ceil((MIN_TARGET - h) / 2));
  return { top: y, bottom: y, left: x, right: x };
};

export function RoundButton({ icon, onPress, size = 40, bg = G.fill, color = G.label, style, accessibilityLabel }) {
  return (
    <TouchableOpacity
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      activeOpacity={0.7}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      <Ionicons name={icon} size={size * 0.5} color={color} />
    </TouchableOpacity>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <View style={kit.segTrack}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <TouchableOpacity
            key={o.key}
            activeOpacity={0.8}
            onPress={() => onChange(o.key)}
            style={[kit.seg, on && kit.segOn]}
          >
            {o.icon && (
              <Ionicons name={o.icon} size={16} color={on ? G.label : G.label2} />
            )}
            <Text style={[kit.segText, { color: on ? G.label : G.label2 }]}>
              {o.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function Chip({ label, on, onPress, icon }) {
  const bg = on ? G.primary : G.surface;
  const border = on ? G.primary : G.sepStrong;
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
      hitSlop={hitSlopFor(0, 34)}
      style={[kit.chip, { backgroundColor: bg, borderColor: border }]}
    >
      <Text style={[kit.chipText, { color: on ? G.white : G.label }]}>{label}</Text>
      {icon && <Ionicons name={icon} size={14} color={G.white} />}
    </TouchableOpacity>
  );
}

export function Checkbox({ checked, onPress, round = true, size = 22, label }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: !!checked }}
      hitSlop={hitSlopFor(size, size)}
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : 7,
        borderWidth: 2,
        borderColor: checked ? G.primary : G.sepStrong,
        backgroundColor: checked ? G.primary : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {checked && <Ionicons name="checkmark" size={size - 8} color={G.white} />}
    </TouchableOpacity>
  );
}

export function Stepper({ value, onChange, min = 1, max = 99 }) {
  const slop = hitSlopFor(36, 36);
  return (
    <View style={kit.stepper}>
      <TouchableOpacity
        style={[kit.stepBtn, { backgroundColor: G.fill }]}
        onPress={() => onChange(Math.max(min, value - 1))}
        accessibilityRole="button"
        accessibilityLabel="הפחתה"
        accessibilityState={{ disabled: value <= min }}
        hitSlop={slop}
      >
        <Ionicons name="remove" size={18} color={G.label} />
      </TouchableOpacity>
      <Text style={kit.stepValue}>{value}</Text>
      <TouchableOpacity
        style={[kit.stepBtn, { backgroundColor: G.primary }]}
        onPress={() => onChange(Math.min(max, value + 1))}
        accessibilityRole="button"
        accessibilityLabel="הוספה"
        accessibilityState={{ disabled: value >= max }}
        hitSlop={slop}
      >
        <Ionicons name="add" size={18} color={G.white} />
      </TouchableOpacity>
    </View>
  );
}

// Recipe photo, or a flat tint when the recipe has none.
export function RecipeImage({ recipe, image, style, children }) {
  const img = image !== undefined ? image : recipe?.image;
  return (
    <View
      style={[
        { backgroundColor: tintFor(recipe?.id, recipe?.title), overflow: "hidden" },
        style,
      ]}
    >
      {hasPhoto(img) && (
        <Image
          source={getImageSource(img)}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      )}
      {children}
    </View>
  );
}

// Height of the sheet's top strip (grabber + header row) that can be dragged down to close.
export const DRAG_ZONE = 56;

// Lets the vertical scroll views inside a sheet/card tell it how far they are scrolled (see useSheetDrag).
export const SheetScrollContext = createContext(null);

/**
 * Props for a vertical ScrollView/FlatList inside a sheet: it reports its offset to the enclosing sheet, which then
 * lets the content scroll back up instead of dragging the sheet while the content is scrolled down. Outside a sheet
 * the props are inert. Pass `onScroll` to chain your own handler.
 */
export function useSheetScroll(onScroll) {
  const reg = useContext(SheetScrollContext);
  const id = useRef({}).current;
  useEffect(() => () => reg?.remove(id), [reg, id]);
  return {
    scrollEventThrottle: 16,
    onScroll: (e) => {
      reg?.set(id, e?.nativeEvent?.contentOffset?.y ?? 0); // only the vertical offset counts
      onScroll?.(e);
    },
  };
}

// ScrollView that reports its vertical offset to the enclosing sheet (horizontal rails are left alone).
export function SheetScrollView({ onScroll, horizontal, ...rest }) {
  const sheet = useSheetScroll(onScroll);
  return <ScrollView horizontal={horizontal} {...(horizontal ? { onScroll } : sheet)} {...rest} />;
}

/**
 * Drag-down-to-close for a bottom sheet or floating card. Spread `panHandlers` and set `ref={dragRef}` on the view
 * wrapping the card's content (its top edge is the top of the drag zone), and wrap the content in
 * `<SheetScrollContext.Provider value={scroll}>`. A downward drag (more vertical than sideways, one finger) claims
 * the touch from anywhere on the card (capture phase, so the parent wins), except when it starts over vertical scroll
 * content that is scrolled down (see useSheetScroll): then the content scrolls back up. A drag that starts in the
 * top DRAG_ZONE px is always claimed. Taps on buttons are left alone. `y` follows the finger; `shouldClose(g)`
 * decides on release.
 */
export function useSheetDrag({ y, onClose, shouldClose, native, visibleRef }) {
  const offsets = useRef(new Map()).current; // each registered scroll view's vertical offset
  const scrolled = useRef(false);
  const scroll = useRef({
    set: (id, off) => {
      offsets.set(id, off);
      scrolled.current = [...offsets.values()].some((o) => o > 0);
    },
    remove: (id) => {
      offsets.delete(id);
      scrolled.current = [...offsets.values()].some((o) => o > 0);
    },
  }).current;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const closeIf = useRef(shouldClose);
  closeIf.current = shouldClose;
  const backRef = useRef(null); // pending spring-back after a close that did not hide the sheet
  useEffect(() => () => clearTimeout(backRef.current), []);
  // The drag view's top edge, in the same page coordinates as the touches. It is measured when a finger goes down
  // (the sheet may have moved or grown since it opened). A wrapper's onLayout `y` is not used: it is relative to its
  // parent and, inside an Android Modal, can be off by the status bar, which shrank the drag zone to nothing.
  const topRef = useRef(null); // null until measured: then any downward drag is allowed
  const dragRef = useRef(null);
  const downRef = useRef(null); // pageY where the claimed finger went down
  const startGrant = useRef(false); // the card took the touch when it began (nothing else wanted it)
  const yielded = useRef(false); // a start-granted drag that turned into a scroll of the card's content
  const inZone = (pageY) => topRef.current !== null && pageY - topRef.current <= DRAG_ZONE;
  // A start-granted touch shares the gesture with native scroll views inside the card. Once the content is scrolled
  // (and the finger did not start in the top strip) the gesture is a scroll: the card stays put until the finger lifts.
  const follows = () => {
    if (startGrant.current && !yielded.current && scrolled.current && !(downRef.current !== null && inZone(downRef.current))) yielded.current = true;
    return !yielded.current;
  };
  const travel = (g) => (downRef.current === null || !Number.isFinite(g.moveY) || g.moveY === 0 ? g.dy : g.moveY - downRef.current);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        dragRef.current?.measure?.((x, yy, w, h, pageX, pageY) => {
          if (Number.isFinite(pageY)) topRef.current = pageY;
        });
        return false; // only observes; taps still reach buttons and rows
      },
      // A touch that no button or row takes (plain text, the grabber, empty space) belongs to the card, so a drag
      // that starts there works too. Android only offers the later move to the card when something owns the touch.
      onStartShouldSetPanResponder: (e) => {
        const h = e.touchHistory;
        if (h && h.numberActiveTouches > 1) return false;
        startGrant.current = true;
        yielded.current = false;
        downRef.current = e.nativeEvent?.pageY ?? null;
        return true;
      },
      // A drag claimed from the start may still be a scroll of content inside the card: let a native scroll view take
      // it. A drag claimed on a downward move blocks native scrolling while the card follows the finger.
      onShouldBlockNativeResponder: () => !startGrant.current,
      onMoveShouldSetPanResponderCapture: (e, g) => {
        // g.y0 is only set once this view is granted the touch, so read where the finger went down from the history
        const h = e.touchHistory;
        // a second finger (pinch, two-handed scroll) is not a sheet drag
        if (h.numberActiveTouches !== 1 || h.indexOfSingleActiveTouch < 0 || !h.touchBank[h.indexOfSingleActiveTouch]) return false;
        const startY = h.touchBank[h.indexOfSingleActiveTouch].startPageY ?? 0;
        if (scrolled.current && !inZone(startY)) return false; // the content scrolls back up first
        const claim = g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx);
        if (claim) {
          downRef.current = startY;
          startGrant.current = false;
          yielded.current = false;
        }
        return claim;
      },
      onPanResponderTerminationRequest: () => false,
      // Distances count from where the finger went down, not from where the card took over the drag: on a slow
      // device the takeover can come late in the swipe, and counting from there made full swipes fall short.
      onPanResponderMove: (_, g) => y.setValue(follows() ? Math.max(0, travel(g)) : 0), // 1:1 with the finger
      onPanResponderRelease: (_, g) => {
        if (follows() && closeIf.current({ ...g, dy: travel(g) })) {
          closeRef.current?.();
          // a parent that ignores onClose (stays visible) would leave the sheet stuck where it was dropped
          clearTimeout(backRef.current);
          backRef.current = setTimeout(() => {
            if (!visibleRef || visibleRef.current) Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: native }).start();
          }, 50);
        } else Animated.spring(y, { toValue: 0, ...(g.vy > 0.5 ? SPRING.flick : SPRING.sheet), velocity: g.vy, useNativeDriver: native }).start();
      },
      onPanResponderTerminate: () => {
        Animated.spring(y, { toValue: 0, ...SPRING.sheet, useNativeDriver: native }).start();
      },
    })
  ).current;
  return { panHandlers: pan.panHandlers, dragRef, scroll };
}

// Plain bottom sheet over a scrim. Slides in and out itself (so it can follow a finger) and closes on a swipe down
// from its top strip (past 120px or a fast flick) or a tap on the scrim.
export function Sheet({ visible, onClose, onClosed, children, radius = 28 }) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height: H } = Dimensions.get("window");
  const native = Platform.OS !== "web";
  const y = useRef(new Animated.Value(H)).current;
  const fade = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  // lets callers navigate only once the commit that removed the Modal has run
  const wasMounted = useRef(mounted);
  useEffect(() => {
    if (wasMounted.current && !mounted) closedRef.current?.();
    wasMounted.current = mounted;
  }, [mounted]);
  useToastInModal(visible); // toasts draw inside this Modal while it is open (see ToastOutlet)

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
      // an interrupted fade still unmounts (an invisible Modal would block touches) unless it was reopened meanwhile
      Animated.timing(fade, { toValue: 0, duration: SPRING.fade, useNativeDriver: native }).start(({ finished } = {}) => {
        if (!finished && visibleRef.current) return;
        setMounted(false);
      });
      if (!reduced) Animated.spring(y, { toValue: H, ...SPRING.sheet, useNativeDriver: native }).start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, reduced]);

  const { panHandlers, dragRef, scroll } = useSheetDrag({
    y,
    onClose,
    native,
    visibleRef,
    shouldClose: (g) => g.dy > 120 || g.vy > 1,
  });

  if (!mounted) return null;
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, backgroundColor: G.scrim }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="סגירה" />
      </Animated.View>
      <View style={kit.sheetWrap} pointerEvents="box-none">
        <Animated.View
          style={[
            kit.sheet,
            {
              borderTopLeftRadius: radius,
              borderTopRightRadius: radius,
              paddingBottom: 34 + Math.max(0, insets.bottom - 20),
              transform: [{ translateY: reduced ? 0 : y }],
              opacity: reduced ? fade : 1,
            },
          ]}
        >
          <View ref={dragRef} testID="sheet-drag" collapsable={false} style={{ flexShrink: 1 }} {...panHandlers}>
            <View style={kit.grabber} />
            <SheetScrollContext.Provider value={scroll}>{children}</SheetScrollContext.Provider>
          </View>
        </Animated.View>
      </View>
      <ToastOutlet inModal />
    </Modal>
  );
}

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

// The toast's state, shared so a second outlet can draw it inside a Modal (a Modal covers the page's own outlet).
const ToastHostContext = createContext(null);

// Draws the current toast. The provider draws one over the page; a GlassSheet draws one inside its Modal and,
// while it is open, the page's own outlet steps aside so there is a single toast on screen.
export function ToastOutlet({ inModal = false }) {
  const host = useContext(ToastHostContext);
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  if (!host || host.message === null) return null;
  if (!inModal && host.hosted > 0) return null;
  if (inModal && host.hosted === 0) return null; // a closing sheet hands the toast to the page outlet at once
  const { message, opacity, hide, modalBottom } = host;
  return (
    <Animated.View
      pointerEvents={message.action ? "box-none" : "none"}
      style={[kit.toastWrap, // inside a sheet the toast floats just above the sheet's footer (see useToastBottom); on the page, above the tab bar
        { bottom: inModal ? modalBottom ?? insets.bottom + 160 : tabSpace + 8 },
        { opacity },
      ]}
    >
      <View style={[kit.toast, message.action && kit.toastWithAction]}>
        <Text style={[kit.toastText, message.action && { textAlign: "auto", flexShrink: 1 }]}>{message.text}</Text>
        {message.action && (
          <TouchableOpacity
            style={kit.toastAction}
            activeOpacity={0.7}
            onPress={() => {
              hide();
              message.action.onPress();
            }}
          >
            <Text style={kit.toastActionText}>{message.action.label}</Text>
          </TouchableOpacity>
        )}
      </View>
    </Animated.View>
  );
}

// A sheet's content calls this with the distance from the screen bottom to the top of its footer, so an
// in-sheet toast sits above the footer buttons (and below the header). Cleared when the content unmounts.
export function useToastBottom(bottom) {
  const host = useContext(ToastHostContext);
  const setBottom = host?.setModalBottom;
  useEffect(() => {
    if (!setBottom) return undefined;
    setBottom(bottom);
    return () => setBottom(null);
  }, [setBottom, bottom]);
}

// A Modal calls this while it is visible so toasts show above it.
export function useToastInModal(open) {
  const host = useContext(ToastHostContext);
  const hostRef = useRef(host);
  hostRef.current = host;
  useEffect(() => {
    if (!open || !hostRef.current) return undefined;
    const { hostModal } = hostRef.current;
    hostModal(1);
    return () => hostModal(-1);
  }, [open]);
}

// toast(text) shows a short note. toast(text, { label, onPress }) adds one button
// (for example "ביטול" to undo) and stays up longer so there is time to tap it.
export function ToastProvider({ children }) {
  const [message, setMessage] = useState(null);
  const [hosted, setHosted] = useState(0);
  const [modalBottom, setModalBottom] = useState(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef(null);

  const hide = useCallback(() => {
    clearTimeout(timer.current);
    Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(
      () => setMessage(null)
    );
  }, [opacity]);

  const show = useCallback(
    (text, action) => {
      setMessage({ text, action: action || null });
      clearTimeout(timer.current);
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      timer.current = setTimeout(hide, action ? 7000 : 2600);
    },
    [opacity, hide]
  );
  const hostModal = useCallback((d) => setHosted((n) => Math.max(0, n + d)), []);

  useEffect(() => () => clearTimeout(timer.current), []);

  const host = useMemo(
    () => ({ message, opacity, hide, hosted, hostModal, modalBottom, setModalBottom }),
    [message, opacity, hide, hosted, hostModal, modalBottom]
  );
  return (
    <ToastContext.Provider value={show}>
      <ToastHostContext.Provider value={host}>
        {children}
        <ToastOutlet />
      </ToastHostContext.Provider>
    </ToastContext.Provider>
  );
}

// Compact - value + control for a quantity. The minus becomes a trash can when
// `removeAtMin` is set, so the last tap removes the item instead of going below it.
export function QuantityStepper({ label, onDec, onInc, removeAtMin }) {
  return (
    <View style={kit.qty}>
      <TouchableOpacity
        style={[kit.qtyBtn, { backgroundColor: removeAtMin ? G.dangerSoft : G.fill }]}
        onPress={onDec}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      >
        <Ionicons
          name={removeAtMin ? "trash-outline" : "remove"}
          size={16}
          color={removeAtMin ? G.danger : G.label}
        />
      </TouchableOpacity>
      <Text style={kit.qtyLabel} numberOfLines={1}>
        {label}
      </Text>
      <TouchableOpacity
        style={[kit.qtyBtn, { backgroundColor: G.primary }]}
        onPress={onInc}
        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      >
        <Ionicons name="add" size={16} color={G.white} />
      </TouchableOpacity>
    </View>
  );
}

// Supermarket aisle icon: the illustration, or a placeholder glyph for aisles
// that do not have artwork yet.
export function DepartmentIcon({ name, size = 30 }) {
  const dept = departments.find((d) => d.name === name) || departments[departments.length - 1];
  if (dept.image) {
    return <Image source={dept.image} style={{ width: size, height: size }} resizeMode="contain" />;
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: G.warnBg,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name={dept.icon || "ellipse"} size={size * 0.55} color={G.warnText} />
    </View>
  );
}

// Pill switch used by the auto-fill options.
export function Toggle({ on, onPress, label }) {
  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: !!on }}
      hitSlop={hitSlopFor(44, 26)}
      style={{
        width: 44,
        height: 26,
        borderRadius: 13,
        backgroundColor: on ? G.primary : G.sepStrong,
        justifyContent: "center",
        paddingHorizontal: 3,
        // RTL: the knob rests at the start (right) when off and slides left when on.
        alignItems: on ? "flex-end" : "flex-start",
      }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 10,
          backgroundColor: G.white,
          shadowColor: G.shadow,
          shadowOpacity: 0.2,
          shadowRadius: 1,
          shadowOffset: { width: 0, height: 1 },
          elevation: 1,
        }}
      />
    </TouchableOpacity>
  );
}

// "Nothing here" text with optional actions below it (for example a clear-filters or add button as children).
export function EmptyState({ text, children }) {
  return (
    <View style={kit.emptyBox}>
      <Text style={kit.emptyText}>{text}</Text>
      {children}
    </View>
  );
}

export function SectionHeader({ title, link, onLink }) {
  return (
    <View style={kit.sectionRow}>
      <Text style={kit.sectionTitle}>{title}</Text>
      {link ? (
        <TouchableOpacity onPress={onLink}>
          <Text style={kit.sectionLink}>{link}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export const kit = StyleSheet.create({
  segTrack: {
    flexDirection: "row",
    backgroundColor: G.fill,
    borderRadius: 12,
    padding: 3,
  },
  seg: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  segOn: {
    backgroundColor: G.surface,
    shadowColor: G.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  segText: { fontFamily: F.semi, fontSize: 14 },
  chip: {
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  chipText: { fontFamily: F.medium, fontSize: 13 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: {
    fontFamily: F.bold,
    fontSize: 18,
    color: G.label,
    minWidth: 24,
    textAlign: "center",
  },
  qty: { flexDirection: "row", alignItems: "center", gap: 4 },
  qtyBtn: { width: 28, height: 28, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  qtyLabel: {
    minWidth: 52,
    textAlign: "center",
    fontFamily: F.semi,
    fontSize: 13,
    color: G.label,
  },
  scrim: { flex: 1, backgroundColor: G.scrim },
  sheetWrap: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "85%" },
  sheet: {
    backgroundColor: G.bg,
    paddingTop: 10,
    paddingHorizontal: 20,
    flexShrink: 1,
  },
  grabber: {
    width: 38,
    height: 5,
    borderRadius: 3,
    backgroundColor: G.sepStrong,
    alignSelf: "center",
    marginBottom: 14,
  },
  toastWrap: {
    position: "absolute",
    bottom: 124, // above the floating tab bar
    left: 0,
    right: 0,
    alignItems: "center",
  },
  toast: {
    backgroundColor: G.label,
    paddingVertical: 11,
    paddingHorizontal: 18,
    borderRadius: 14,
    maxWidth: "90%",
    shadowColor: G.shadow,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  toastWithAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 6,
    paddingEnd: 6,
  },
  toastAction: {
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: G.darkFill2,
    alignItems: "center",
    justifyContent: "center",
  },
  toastActionText: { color: G.white, fontFamily: F.bold, fontSize: 14 },
  toastText: {
    color: G.white,
    fontFamily: F.medium,
    fontSize: 14,
    lineHeight: 20,
    textAlign: "center",
  },
  emptyBox: { alignItems: "center", gap: 6, paddingBottom: 12 },
  emptyText: { fontFamily: F.body, fontSize: 15, color: G.label2, textAlign: "center", paddingVertical: 24 },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  sectionTitle: { fontFamily: F.display700, fontSize: 21, color: G.label },
  sectionLink: { fontFamily: F.semi, fontSize: 14, color: G.primary },
});
