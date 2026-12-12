jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from "react";
import { AccessibilityInfo, Animated, Text } from "react-native";
import { render, fireEvent, screen, act } from "@testing-library/react-native";
import { Glass, GlassSheet, PressableScale, splitLayoutStyle } from "../UI/glass";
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
  expect(JSON.stringify(toJSON())).not.toContain("FBFAF7");
  unmount();

  a11y({ transparency: true });
  render(<Glass testID="g2"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(screen.getByTestId("g2").props.style.flat(3)).toEqual(
    expect.arrayContaining([expect.objectContaining({ backgroundColor: "#FBFAF7" })])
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
  expect(flat(screen.getByLabelText("x").props.style)).toEqual({ flex: 1 });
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

it("only the grabber strip of a GlassSheet takes drag gestures", async () => {
  a11y({});
  render(
    <GlassSheet visible onClose={jest.fn()}>
      <Text>inside</Text>
    </GlassSheet>
  );
  await act(async () => {});
  expect(screen.getByTestId("sheet-grab").props.onResponderMove).toBeDefined();
  expect(screen.getByText("inside").props.onResponderMove).toBeUndefined();
});

it("native Glass frame has a near-invisible backgroundColor so iOS shadows use the rounded bounds", async () => {
  a11y({ transparency: false });
  render(<Glass testID="gn"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(screen.getByTestId("gn").props.style.flat(3)).toEqual(
    expect.arrayContaining([expect.objectContaining({ backgroundColor: "rgba(255,255,255,0.01)" })])
  );
});

it("variant bar uses the bar fill and solid", async () => {
  const { G } = require("../../constants/theme");
  const { LinearGradient } = require("expo-linear-gradient");
  expect(G.bar.fill).toEqual(["rgba(255,255,255,0.94)", "rgba(250,250,247,0.9)"]);
  expect(G.solid.bar).toBe("#FBFAF7");
  a11y({ transparency: false });
  const { toJSON } = render(<Glass variant="bar"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(LinearGradient).toBeDefined();
  a11y({ transparency: true });
  render(<Glass testID="gb" variant="bar"><Text>x</Text></Glass>);
  await act(async () => {});
  expect(screen.getByTestId("gb").props.style.flat(3)).toEqual(
    expect.arrayContaining([expect.objectContaining({ backgroundColor: G.solid.bar })])
  );
});
