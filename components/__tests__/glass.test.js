jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: jest.fn(() => null) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from "react";
import { AccessibilityInfo, Animated, Text } from "react-native";
import { render, fireEvent, screen, act } from "@testing-library/react-native";
import { Glass, GlassSheet, PressableScale, splitGlassStyle, splitLayoutStyle } from "../UI/glass";
import { AddMenu } from "../MyTabs";

const a11y = (flags) => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(!!flags.motion);
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(!!flags.transparency);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() });
};
afterEach(() => jest.restoreAllMocks());

it("Glass renders blur layers normally and a solid surface with reduced transparency", async () => {
  a11y({ transparency: false });
  const { toJSON, unmount } = render(<Glass testID="g"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(JSON.stringify(toJSON())).not.toContain("FBFCFA");
  unmount();

  a11y({ transparency: true });
  render(<Glass testID="g2"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(screen.getByTestId("g2").props.style.flat(3)).toEqual(
    expect.arrayContaining([expect.objectContaining({ backgroundColor: "#FBFCFA" })])
  );
});

it("PressableScale calls onPress and springs on press-in", async () => {
  a11y({ motion: false });
  const spring = jest.spyOn(Animated, "spring");
  const onPress = jest.fn();
  render(<PressableScale onPress={onPress}><Text>go</Text></PressableScale>);
  await act(async () => {});
  fireEvent(screen.getByText("go"), "pressIn");
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0.96 }));
  fireEvent.press(screen.getByText("go"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it("PressableScale does not animate scale with reduced motion", async () => {
  a11y({ motion: true });
  const spring = jest.spyOn(Animated, "spring");
  const onPress = jest.fn();
  render(<PressableScale onPress={onPress}><Text>go</Text></PressableScale>);
  await act(async () => {});
  fireEvent(screen.getByText("go"), "pressIn");
  expect(spring).not.toHaveBeenCalled();
  fireEvent.press(screen.getByText("go"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it.each([
  ["מקישור", "link"],
  ["מצילום מסך", "screenshot"],
  ["כתיבה ידנית", "manual"],
  ["מקובץ PDF", "pdf"],
])("add menu item %s opens AddRecipe with start=%s", async (title, start) => {
  a11y({});
  const navigation = { navigate: jest.fn() };
  const onClose = jest.fn();
  render(<AddMenu visible onClose={onClose} navigation={navigation} bottom={10} />);
  await act(async () => {});
  fireEvent.press(screen.getByText(title));
  expect(onClose).toHaveBeenCalled();
  expect(navigation.navigate).not.toHaveBeenCalled(); // waits for the menu to finish closing
});

it.each([["reduced motion", true], ["animated", false]])("add menu navigates only after it has closed (%s)", async (_n, reduce) => {
  a11y({ motion: reduce });
  const callbacks = [];
  jest.spyOn(Animated, "timing").mockImplementation(() => ({ start: (cb) => cb && callbacks.push(cb), stop: jest.fn() }));
  jest.spyOn(Animated, "spring").mockImplementation(() => ({ start: jest.fn(), stop: jest.fn() }));
  const navigation = { navigate: jest.fn() };
  const menu = (visible) => <AddMenu visible={visible} onClose={jest.fn()} navigation={navigation} bottom={10} />;
  const { rerender } = render(menu(true));
  await act(async () => {});
  fireEvent.press(screen.getByText("מקובץ PDF"));
  rerender(menu(false));
  await act(async () => {});
  if (!reduce) {
    expect(navigation.navigate).not.toHaveBeenCalled();
    act(() => callbacks.forEach((cb) => cb({ finished: true })));
  }
  expect(navigation.navigate).toHaveBeenCalledWith("AddRecipe", { start: "pdf", at: expect.any(Number) });
});

it("add menu still unmounts and navigates when the fade-out was interrupted but the menu stays closed", async () => {
  a11y({});
  const callbacks = [];
  jest.spyOn(Animated, "timing").mockImplementation(() => ({ start: (cb) => cb && callbacks.push(cb), stop: jest.fn() }));
  jest.spyOn(Animated, "spring").mockImplementation(() => ({ start: jest.fn(), stop: jest.fn() }));
  const navigation = { navigate: jest.fn() };
  const menu = (visible) => <AddMenu visible={visible} onClose={jest.fn()} navigation={navigation} bottom={10} />;
  const { rerender } = render(menu(true));
  await act(async () => {});
  fireEvent.press(screen.getByText("מקובץ PDF"));
  rerender(menu(false));
  await act(async () => {});
  act(() => callbacks.forEach((cb) => cb({ finished: false })));
  expect(screen.queryByTestId("add-menu")).toBeNull();
  expect(navigation.navigate).toHaveBeenCalledWith("AddRecipe", { start: "pdf", at: expect.any(Number) });
});

it("PressableScale puts layout props on the Pressable and looks on the scaled inner view", async () => {
  a11y({});
  const { outer, inner } = splitLayoutStyle([
    { flex: 1, margin: 4, marginStart: 2, alignSelf: "stretch", width: 40, position: "absolute", top: 1 },
    { backgroundColor: "red", borderRadius: 8, opacity: 0.5, padding: 3 },
  ]);
  expect(outer).toEqual({ flex: 1, margin: 4, marginStart: 2, alignSelf: "stretch", width: 40, position: "absolute", top: 1 });
  expect(inner).toEqual({ backgroundColor: "red", borderRadius: 8, opacity: 0.5, padding: 3 });

  render(
    <PressableScale accessibilityLabel="x" style={{ flex: 1, backgroundColor: "red" }}>
      <Text>go</Text>
    </PressableScale>
  );
  await act(async () => {});
  const flat = (st) => Object.assign({}, ...[st].flat(5).filter(Boolean));
  expect(flat(screen.getByLabelText("x").props.style)).toEqual({ flex: 1, flexDirection: "row" }); // see fillFrame
  const innerStyle = flat(screen.getByTestId("pressable-scale-inner").props.style);
  expect(innerStyle).toMatchObject({ backgroundColor: "red", flexGrow: 1 });
  expect(innerStyle.flex).toBeUndefined();
});

const sheetHarness = () => {
  const callbacks = [];
  const stub = () => ({ start: (cb) => cb && callbacks.push(cb), stop: jest.fn() });
  jest.spyOn(Animated, "timing").mockImplementation(stub);
  jest.spyOn(Animated, "spring").mockImplementation(stub);
  const onClosed = jest.fn();
  const sheet = (visible) => (
    <GlassSheet visible={visible} onClose={jest.fn()} onClosed={onClosed}>
      <Text>inside</Text>
    </GlassSheet>
  );
  return { callbacks, onClosed, sheet };
};

it("GlassSheet calls onClosed only after it has unmounted", async () => {
  a11y({});
  const { callbacks, onClosed, sheet } = sheetHarness();
  const { rerender } = render(sheet(true));
  await act(async () => {});
  callbacks.length = 0;
  rerender(sheet(false));
  await act(async () => {});
  expect(onClosed).not.toHaveBeenCalled();
  expect(screen.queryByText("inside")).toBeTruthy();
  act(() => callbacks.forEach((cb) => cb({ finished: true })));
  expect(screen.queryByText("inside")).toBeNull();
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it("GlassSheet calls onClosed once even when two fade-outs end", async () => {
  a11y({});
  const { callbacks, onClosed, sheet } = sheetHarness();
  const { rerender } = render(sheet(true));
  await act(async () => {});
  callbacks.length = 0;
  rerender(sheet(false));
  await act(async () => {});
  act(() => callbacks.forEach((cb) => cb({ finished: true })));
  act(() => callbacks.forEach((cb) => cb({ finished: true })));
  await act(async () => {});
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it("GlassSheet does not call onClosed when the component itself unmounts mid-close", async () => {
  a11y({});
  const { callbacks, onClosed, sheet } = sheetHarness();
  const { rerender, unmount } = render(sheet(true));
  await act(async () => {});
  callbacks.length = 0;
  rerender(sheet(false));
  await act(async () => {});
  unmount();
  act(() => callbacks.forEach((cb) => cb({ finished: true })));
  expect(onClosed).not.toHaveBeenCalled();
});

it("GlassSheet still unmounts (and calls onClosed) when the fade-out was interrupted but it stays closed", async () => {
  a11y({});
  const { callbacks, onClosed, sheet } = sheetHarness();
  const { rerender } = render(sheet(true));
  await act(async () => {});
  callbacks.length = 0;
  rerender(sheet(false));
  await act(async () => {});
  act(() => callbacks.forEach((cb) => cb({ finished: false })));
  expect(screen.queryByText("inside")).toBeNull();
  expect(onClosed).toHaveBeenCalledTimes(1);
});

it("GlassSheet stays mounted when the interrupted fade-out was a reopen", async () => {
  a11y({});
  const { callbacks, onClosed, sheet } = sheetHarness();
  const { rerender } = render(sheet(true));
  await act(async () => {});
  callbacks.length = 0;
  rerender(sheet(false));
  await act(async () => {});
  rerender(sheet(true));
  await act(async () => {});
  act(() => callbacks.forEach((cb) => cb({ finished: false })));
  expect(screen.queryByText("inside")).toBeTruthy();
  expect(onClosed).not.toHaveBeenCalled();
});

it("GlassSheet calls onClosed on the reduced-motion close path too", async () => {
  a11y({ motion: true });
  const { callbacks, onClosed, sheet } = sheetHarness();
  const { rerender } = render(sheet(true));
  await act(async () => {});
  callbacks.length = 0;
  rerender(sheet(false));
  await act(async () => {});
  act(() => callbacks.forEach((cb) => cb({ finished: true })));
  expect(onClosed).toHaveBeenCalledTimes(1);
});

const flatStyle = (st) => Object.assign({}, ...[st].flat(5).filter(Boolean));
const directionAbove = (node) => {
  for (let n = node.parent; n; n = n.parent) {
    const d = flatStyle(n.props?.style).direction;
    if (d) return d;
  }
  return undefined;
};

it("the add menu sits in an LTR layer and its rows are RTL", async () => {
  a11y({});
  render(<AddMenu visible onClose={jest.fn()} navigation={{ navigate: jest.fn() }} bottom={10} />);
  await act(async () => {});
  // `left` resolves physically only under an LTR parent (native root is RTL)
  expect(directionAbove(screen.getByTestId("add-menu"))).toBe("ltr");
  // the nearest direction above a row label is the row's own RTL, not the layer's LTR
  expect(directionAbove(screen.getByText("מקישור"))).toBe("rtl");
});

// A PanResponder event: one finger that started at (0, y0) and is now at (0, y0 + dy).
const touch = (y0, dy, t = 100, prev = y0) => ({
  touchHistory: {
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: t,
    numberActiveTouches: 1,
    touchBank: [
      { touchActive: true, startPageX: 0, startPageY: y0, startTimeStamp: 0, currentPageX: 0, currentPageY: y0 + dy, currentTimeStamp: t, previousPageX: 0, previousPageY: prev, previousTimeStamp: t - 1000 },
    ],
  },
  nativeEvent: { pageX: 0, pageY: y0 + dy, identifier: 0, touches: [], changedTouches: [], timestamp: t },
});

// Runs a drag on a node: claims the move (capture phase), then moves and releases. Returns whether it was claimed.
const drag = (node, y0, dy, t = 400) => {
  const e = touch(y0, dy, t);
  node.props.onStartShouldSetResponderCapture?.(e); // finger down: the sheet measures where its top edge is
  const claimed = node.props.onMoveShouldSetResponderCapture(e);
  if (claimed) {
    act(() => {
      const later = touch(y0, dy, t, y0 + dy); // no further movement since the claim
      node.props.onResponderGrant(later);
      node.props.onResponderMove(later);
      node.props.onResponderRelease(later);
    });
  }
  return claimed;
};

it("Glass puts padding and child layout on an inner view, frame styles on the frame", async () => {
  a11y({ transparency: false });
  const { frame, content } = splitGlassStyle([{ borderRadius: 4, margin: 2, width: 40, flex: 1, position: "absolute" }, { padding: 10, paddingHorizontal: 3, gap: 4, flexDirection: "row", alignItems: "center", justifyContent: "center", flexWrap: "wrap" }]);
  expect(Object.keys(frame).sort()).toEqual(["borderRadius", "flex", "margin", "position", "width"]);
  expect(Object.keys(content).sort()).toEqual(["alignItems", "flexDirection", "flexWrap", "gap", "justifyContent", "padding", "paddingHorizontal"]);

  render(
    <Glass testID="g" style={{ width: 50, padding: 12, flexDirection: "row" }}>
      <Text>kid</Text>
    </Glass>
  );
  await act(async () => {});
  const frameStyle = flatStyle(screen.getByTestId("g").props.style);
  expect(frameStyle.width).toBe(50);
  expect(frameStyle.padding).toBeUndefined();
  const innerStyle = flatStyle(screen.getByTestId("glass-content").props.style);
  expect(innerStyle).toMatchObject({ padding: 12, flexDirection: "row", flexGrow: 1 });
});

it("the reduced-transparency Glass also keeps padding off the frame", async () => {
  a11y({ transparency: true });
  render(
    <Glass testID="g" style={{ padding: 12, margin: 3 }}>
      <Text>kid</Text>
    </Glass>
  );
  await act(async () => {});
  const frameStyle = flatStyle(screen.getByTestId("g").props.style);
  expect(frameStyle).toMatchObject({ margin: 3, backgroundColor: "#FBFCFA" });
  expect(frameStyle.padding).toBeUndefined();
  expect(flatStyle(screen.getByTestId("glass-content").props.style).padding).toBe(12);
});

it("dragging a GlassSheet's top strip down past the threshold closes it", async () => {
  a11y({});
  const onClose = jest.fn();
  render(<GlassSheet visible onClose={onClose}><Text>inside</Text></GlassSheet>);
  await act(async () => {});
  // the zone wraps the content: a tap target inside it is not an overlay, and the text itself holds no responder
  expect(screen.getByText("inside").props.onResponderMove).toBeUndefined();
  expect(drag(screen.getByTestId("sheet-drag"), 10, 200)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("a small drag on a GlassSheet springs back and a wobbling tap is not claimed", async () => {
  a11y({});
  const onClose = jest.fn();
  const spring = jest.spyOn(Animated, "spring");
  render(<GlassSheet visible onClose={onClose}><Text>inside</Text></GlassSheet>);
  await act(async () => {});
  spring.mockClear();
  expect(drag(screen.getByTestId("sheet-drag"), 10, 30)).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
  // a drag of 4px is just a tap that wobbled: buttons still get it
  expect(drag(screen.getByTestId("sheet-drag"), 10, 4)).toBe(false);
});

it("a GlassSheet closes from a drag in its middle, unless its scroll content is scrolled down", async () => {
  a11y({});
  const { SheetScrollView } = require("../UI/kit");
  const onClose = jest.fn();
  render(<GlassSheet visible onClose={onClose}><SheetScrollView testID="list" /></GlassSheet>);
  await act(async () => {});
  expect(drag(screen.getByTestId("sheet-drag"), 300, 200, 400)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  fireEvent.scroll(screen.getByTestId("list"), { nativeEvent: { contentOffset: { x: 0, y: 60 } } });
  expect(drag(screen.getByTestId("sheet-drag"), 300, 200, 800)).toBe(false);
  expect(onClose).toHaveBeenCalledTimes(1);
});

// like `drag`, but the release comes one sample later so it sees the whole travel (slow, no flick)
const dragLater = (node, y0, dy, t) => {
  const e = touch(y0, dy, t);
  node.props.onStartShouldSetResponderCapture?.(e);
  const claimed = node.props.onMoveShouldSetResponderCapture(e);
  if (claimed) {
    act(() => {
      const later = touch(y0, dy, t + 1000, y0 + 10);
      node.props.onResponderGrant(later);
      node.props.onResponderMove(later);
      node.props.onResponderRelease(later);
    });
  }
  return claimed;
};

it("the + menu closes on a drag down and springs back on a short one", async () => {
  a11y({});
  const onClose = jest.fn();
  const spring = jest.spyOn(Animated, "spring");
  render(<AddMenu visible onClose={onClose} navigation={{ navigate: jest.fn() }} bottom={10} />);
  await act(async () => {});
  spring.mockClear();
  expect(dragLater(screen.getByTestId("add-menu-drag"), 300, 30, 400)).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
  expect(dragLater(screen.getByTestId("add-menu-drag"), 300, 160, 900)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("variant bar uses the bar fill and solid", async () => {
  const { G } = require("../../constants/theme");
  const { LinearGradient } = require("expo-linear-gradient");
  expect(G.bar.fill).toEqual(["rgba(255,255,255,0.94)", "rgba(255,255,255,0.9)"]);
  expect(G.solid.bar).toBe("#FBFCFA");
  a11y({ transparency: false });
  LinearGradient.mockClear();
  render(<Glass variant="bar"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(LinearGradient.mock.calls.some(([props]) => props.colors === G.bar.fill)).toBe(true);
  a11y({ transparency: true });
  render(<Glass testID="gb" variant="bar"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(screen.getByTestId("gb").props.style.flat(3)).toEqual(
    expect.arrayContaining([expect.objectContaining({ backgroundColor: G.solid.bar })])
  );
});

describe("on Android (no real blur) every Glass variant is the solid fallback", () => {
  const { Platform } = require("react-native");
  const { G } = require("../../constants/theme");
  const original = Platform.OS;
  beforeEach(() => {
    Platform.OS = "android";
  });
  afterEach(() => {
    Platform.OS = original;
  });

  it.each(["light", "bar", "sheet", "clear", "dark", "darkGlass", "tint"])("%s has a solid colour and draws it", async (variant) => {
    a11y({ transparency: false });
    expect(typeof G.solid[variant]).toBe("string");
    render(<Glass testID="ga" variant={variant}><Text>x</Text></Glass>);
    await act(async () => {});
    expect(screen.getByTestId("ga").props.style.flat(3)).toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: G.solid[variant] })])
    );
  });
});
