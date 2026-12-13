jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from "react";
import { AccessibilityInfo, Animated } from "react-native";
import { render, screen, act } from "@testing-library/react-native";
import NutritionCard, { NutritionButton } from "../NutritionCard";

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() });
});
afterEach(() => jest.restoreAllMocks());

const flat = (st) => Object.assign({}, ...[st].flat(5).filter(Boolean));
// The first explicit direction above a node (native: a parent's `direction` decides how `left` resolves).
const directionAbove = (node) => {
  for (let n = node.parent; n; n = n.parent) {
    const d = flat(n.props?.style).direction;
    if (d) return d;
  }
  return undefined;
};

const state = {
  status: "ready",
  value: { per_serving: { calories: 200, protein_g: 10 }, total: { calories: 800, protein_g: 40 } },
};

it("the nutrition button sits under an LTR layer so left is the physical left", async () => {
  render(<NutritionButton onPress={jest.fn()} bottom={10} />);
  await act(async () => {});
  expect(directionAbove(screen.getByTestId("nutrition-button"))).toBe("ltr");
});

it("the open card and its close button sit under an LTR layer; the card text stays RTL", async () => {
  render(
    <NutritionCard visible onClose={jest.fn()} bottom={10} state={state} servings={4} always={false} onAlwaysChange={jest.fn()} onRetry={jest.fn()} />
  );
  await act(async () => {});
  expect(directionAbove(screen.getByTestId("nutrition-card"))).toBe("ltr");
  expect(directionAbove(screen.getByTestId("nutrition-close"))).toBe("ltr");
  expect(directionAbove(screen.getByText("ערכים תזונתיים · הערכה"))).toBe("rtl");
});

// One finger from (0, y0) to (0, y0 + dy); each sample gets its own timestamp t.
const touch = (y0, dy, t, prev = y0) => ({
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
const dragCard = (dy, t) => {
  const node = screen.getByTestId("nutrition-drag");
  const e = touch(300, dy, t);
  node.props.onStartShouldSetResponderCapture?.(e);
  const claimed = node.props.onMoveShouldSetResponderCapture(e);
  if (claimed) {
    act(() => {
      const later = touch(300, dy, t + 1000, 310); // a later sample, so the release sees the whole travel
      node.props.onResponderGrant(later);
      node.props.onResponderMove(later);
      node.props.onResponderRelease(later);
    });
  }
  return claimed;
};
const renderCard = (onClose) =>
  render(
    <NutritionCard visible onClose={onClose} bottom={10} state={state} servings={4} always={false} onAlwaysChange={jest.fn()} onRetry={jest.fn()} />
  );

it("dragging the card down past ~100px closes it", async () => {
  const onClose = jest.fn();
  renderCard(onClose);
  await act(async () => {});
  expect(dragCard(160, 400)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("a short drag springs the card back and a tap-sized wobble is not claimed", async () => {
  const onClose = jest.fn();
  const spring = jest.spyOn(Animated, "spring");
  renderCard(onClose);
  await act(async () => {});
  spring.mockClear();
  expect(dragCard(30, 400)).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
  expect(dragCard(4, 900)).toBe(false);
});
