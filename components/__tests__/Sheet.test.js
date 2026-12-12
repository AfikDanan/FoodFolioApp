jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

import React from "react";
import { Animated, Text } from "react-native";
import { render, fireEvent, screen, act } from "@testing-library/react-native";
import { Sheet } from "../UI/kit";

const touch = (y0, dy, t, prev) => ({
  touchHistory: {
    indexOfSingleActiveTouch: 0,
    mostRecentTimeStamp: t,
    numberActiveTouches: 1,
    touchBank: [
      { touchActive: true, startPageX: 0, startPageY: y0, startTimeStamp: 0, currentPageX: 0, currentPageY: y0 + dy, currentTimeStamp: t, previousPageX: 0, previousPageY: prev, previousTimeStamp: t - dt },
    ],
  },
  nativeEvent: { pageX: 0, pageY: y0 + dy, identifier: 0, touches: [], changedTouches: [], timestamp: t },
});
let dt = 1000; // ms between the previous and the current sample: slow unless a test says otherwise
let clock = 1000;
// Finger down at y=10 (inside the top strip): a first 10px move claims it, then it travels to `dy`.
const drag = (dy, { fast = false } = {}) => {
  const node = screen.getByTestId("sheet-drag");
  dt = fast ? 10 : 1000;
  clock += 5000;
  const first = touch(10, 10, clock, 10);
  node.props.onStartShouldSetResponderCapture?.(first); // finger down: the sheet measures where its top edge is
  const claimed = node.props.onMoveShouldSetResponderCapture(first);
  if (claimed) {
    act(() => {
      node.props.onResponderGrant(first);
      const last = touch(10, dy, clock + dt, 20);
      node.props.onResponderMove(last);
      node.props.onResponderRelease(last);
    });
  }
  return claimed;
};

const open = () => {
  const onClose = jest.fn();
  render(
    <Sheet visible onClose={onClose}>
      <Text>inside</Text>
    </Sheet>
  );
  return onClose;
};

it("closes when dragged down past 120px", () => {
  const onClose = open();
  expect(drag(150)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("closes on a fast flick even when short", () => {
  const onClose = open();
  expect(drag(40, { fast: true })).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("springs back after a small slow drag", () => {
  const spring = jest.spyOn(Animated, "spring");
  const onClose = open();
  spring.mockClear();
  expect(drag(40)).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
  spring.mockRestore();
});

it("ignores tiny moves (taps on header buttons) and leaves the content without a responder", () => {
  const onClose = open();
  dt = 1000;
  expect(screen.getByTestId("sheet-drag").props.onMoveShouldSetResponderCapture(touch(10, 4, 90000, 10))).toBe(false);
  expect(screen.getByText("inside").props.onResponderMove).toBeUndefined();
  expect(onClose).not.toHaveBeenCalled();
});

// The drag zone is measured in page coordinates (like the touches) when the finger goes down.
const hookDrag = (top, y0) => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const y = new Animated.Value(0);
  const { result } = renderHook(() => useSheetDrag({ y, onClose: jest.fn(), shouldClose: () => false, native: false }));
  result.current.dragRef.current = { measure: (cb) => cb(0, 999, 300, 300, 0, top) }; // layout y (999) is ignored
  const e = touch(y0, 10, 5000, y0);
  result.current.panHandlers.onStartShouldSetResponderCapture(e);
  return result.current.panHandlers.onMoveShouldSetResponderCapture(e);
};

it("a drag that began below the top strip (content scrolling) is not claimed", () => {
  expect(hookDrag(100, 510)).toBe(false); // 410px into the sheet
});

it("a drag from the top strip is claimed even when the sheet's parent is offset (Android status bar)", () => {
  expect(hookDrag(500, 520)).toBe(true); // 20px into the sheet
  expect(hookDrag(500, 556)).toBe(true); // edge of the 56px zone
  expect(hookDrag(500, 600)).toBe(false);
});

it("still closes from the scrim", () => {
  const onClose = open();
  fireEvent.press(screen.getByLabelText("סגירה"));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("a second finger down means the gesture is not claimed", () => {
  open();
  const t = touch(10, 10, 99000, 10);
  t.touchHistory.numberActiveTouches = 2;
  expect(screen.getByTestId("sheet-drag").props.onMoveShouldSetResponderCapture(t)).toBe(false);
  const none = touch(10, 10, 99000, 10);
  none.touchHistory.indexOfSingleActiveTouch = -1;
  expect(screen.getByTestId("sheet-drag").props.onMoveShouldSetResponderCapture(none)).toBe(false);
});

it("springs back to 0 when onClose is ignored and the sheet is still visible", () => {
  jest.useFakeTimers();
  const spring = jest.spyOn(Animated, "spring");
  const onClose = open();
  expect(drag(150)).toBe(true);
  expect(onClose).toHaveBeenCalledTimes(1);
  spring.mockClear();
  act(() => jest.advanceTimersByTime(100));
  expect(spring).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));
  spring.mockRestore();
  jest.useRealTimers();
});
