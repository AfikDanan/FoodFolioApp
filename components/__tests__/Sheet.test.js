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

it("closes when dragged down from the middle of the sheet", () => {
  const onClose = open();
  const node = screen.getByTestId("sheet-drag");
  dt = 1000;
  const e = touch(300, 10, 90000, 300);
  expect(node.props.onMoveShouldSetResponderCapture(e)).toBe(true);
  act(() => {
    node.props.onResponderGrant(e);
    const last = touch(300, 150, 91000, 310);
    node.props.onResponderMove(last);
    node.props.onResponderRelease(last);
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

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
// `scrolled` registers a vertical scroll offset with the hook's registry first.
const hookDrag = (top, y0, scrolled) => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const y = new Animated.Value(0);
  const { result } = renderHook(() => useSheetDrag({ y, onClose: jest.fn(), shouldClose: () => false, native: false }));
  if (scrolled !== undefined) result.current.scroll.set("list", scrolled);
  result.current.dragRef.current = { measure: (cb) => cb(0, 999, 300, 300, 0, top) }; // layout y (999) is ignored
  const e = touch(y0, 10, 5000, y0);
  result.current.panHandlers.onStartShouldSetResponderCapture(e);
  return result.current.panHandlers.onMoveShouldSetResponderCapture(e);
};

it("a drag from the middle of the sheet is claimed when nothing is scrolled", () => {
  expect(hookDrag(100, 510)).toBe(true); // 410px into the sheet
  expect(hookDrag(100, 510, 0)).toBe(true); // a scroll view at the top does not block
});

it("a drag over content scrolled down is not claimed (the content scrolls back up)", () => {
  expect(hookDrag(100, 510, 40)).toBe(false);
});

it("a drag from the top strip is claimed even while the content is scrolled", () => {
  expect(hookDrag(100, 120, 40)).toBe(true);
});

it("a drag from the top strip is claimed even when the sheet's parent is offset (Android status bar)", () => {
  expect(hookDrag(500, 520)).toBe(true); // 20px into the sheet
  expect(hookDrag(500, 556)).toBe(true); // edge of the 56px zone
});

it("an unregistered scroll view no longer blocks, and the max offset of several counts", () => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const { result } = renderHook(() => useSheetDrag({ y: new Animated.Value(0), onClose: jest.fn(), shouldClose: () => false, native: false }));
  const move = () => result.current.panHandlers.onMoveShouldSetResponderCapture(touch(300, 10, (clock += 5000), 300)); // a new timestamp per sample
  result.current.scroll.set("a", 0);
  result.current.scroll.set("b", 25);
  expect(move()).toBe(false);
  result.current.scroll.remove("b");
  expect(move()).toBe(true);
});

describe("SheetScrollView inside a Sheet", () => {
  const { SheetScrollView } = require("../UI/kit");
  const scrollTo = (x, yy) => fireEvent.scroll(screen.getByTestId("list"), { nativeEvent: { contentOffset: { x, y: yy } } });
  const mid = () => screen.getByTestId("sheet-drag").props.onMoveShouldSetResponderCapture(touch(300, 10, (clock += 5000), 300));
  const setup = () => {
    render(
      <Sheet visible onClose={jest.fn()}>
        <SheetScrollView testID="list" />
      </Sheet>
    );
  };

  it("blocks the sheet drag while scrolled down and releases it back at the top", () => {
    setup();
    expect(mid()).toBe(true);
    scrollTo(0, 80);
    expect(mid()).toBe(false);
    scrollTo(0, 0);
    expect(mid()).toBe(true);
  });

  it("is not blocked by a horizontal offset", () => {
    setup();
    scrollTo(120, 0);
    expect(mid()).toBe(true);
  });

  it("stops blocking once unmounted", () => {
    const { rerender } = render(
      <Sheet visible onClose={jest.fn()}>
        <SheetScrollView testID="list" />
      </Sheet>
    );
    scrollTo(0, 80);
    expect(mid()).toBe(false);
    rerender(
      <Sheet visible onClose={jest.fn()}>
        <Text>no list</Text>
      </Sheet>
    );
    expect(mid()).toBe(true);
  });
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

it("counts the swipe from where the finger went down, even when the card takes over late (slow device)", () => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const onClose = jest.fn();
  const y = new Animated.Value(0);
  const { result } = renderHook(() =>
    useSheetDrag({ y, onClose, shouldClose: (g) => g.dy > 120, native: false })
  );
  const h = result.current.panHandlers;
  dt = 1000; // slow, so velocity doesn't close it
  // finger down at 10; the first move the card sees is already at 70 (takeover after 60px)
  const late = touch(10, 60, 10000, 10);
  h.onStartShouldSetResponderCapture(late);
  expect(h.onMoveShouldSetResponderCapture(late)).toBe(true);
  act(() => {
    h.onResponderGrant(late);
    const end = touch(10, 140, 11000, 70); // 140px from the finger-down point, only 80 since the takeover
    h.onResponderMove(end);
    h.onResponderRelease(end);
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("a drag that starts on plain text (no button takes the touch) belongs to the card and closes it", () => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const onClose = jest.fn();
  const y = new Animated.Value(0);
  const { result } = renderHook(() => useSheetDrag({ y, onClose, shouldClose: (g) => g.dy > 100, native: false }));
  const h = result.current.panHandlers;
  dt = 1000;
  const down = touch(300, 0, 20000, 300);
  expect(h.onStartShouldSetResponder(down)).toBe(true);
  act(() => {
    h.onResponderGrant(down);
    const end = touch(300, 180, 21000, 300);
    h.onResponderMove(end);
    h.onResponderRelease(end);
  });
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("a tap on plain text in the card does not close it", () => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const onClose = jest.fn();
  const y = new Animated.Value(0);
  const { result } = renderHook(() => useSheetDrag({ y, onClose, shouldClose: (g) => g.dy > 100 || g.vy > 1, native: false }));
  const h = result.current.panHandlers;
  const down = touch(300, 0, 30000, 300);
  h.onStartShouldSetResponder(down);
  act(() => {
    h.onResponderGrant(down);
    h.onResponderRelease(touch(300, 0, 30100, 300));
  });
  expect(onClose).not.toHaveBeenCalled();
});

// A start-granted touch does not block native scrolling, so it can be a scroll of a list inside the card.
const startDrag = (scrollDuring, { top = 100, y0 = 400, scrolledBefore } = {}) => {
  const { useSheetDrag } = require("../UI/kit");
  const { renderHook } = require("@testing-library/react-native");
  const onClose = jest.fn();
  const y = new Animated.Value(0);
  const { result } = renderHook(() => useSheetDrag({ y, onClose, shouldClose: (g) => g.dy > 100, native: false }));
  const h = result.current.panHandlers;
  if (scrolledBefore !== undefined) result.current.scroll.set("list", scrolledBefore);
  result.current.dragRef.current = { measure: (cb) => cb(0, 0, 300, 300, 0, top) };
  dt = 1000;
  clock += 5000;
  const down = touch(y0, 0, clock, y0);
  h.onStartShouldSetResponderCapture(down);
  h.onStartShouldSetResponder(down);
  let moved;
  act(() => {
    h.onResponderGrant(down);
    if (scrollDuring !== undefined) result.current.scroll.set("list", scrollDuring);
    h.onResponderMove(touch(y0, 90, clock + 500, y0));
    moved = y.__getValue();
    if (scrollDuring !== undefined) result.current.scroll.set("list", 0); // the list scrolled back to its top
    const end = touch(y0, 180, clock + 1000, y0 + 90);
    h.onResponderMove(end);
    h.onResponderRelease(end);
  });
  return { onClose, moved };
};

it("a start-granted drag over a scrolled list scrolls it and does not move or close the card", () => {
  const r = startDrag(undefined, { scrolledBefore: 60 });
  expect(r.moved).toBe(0);
  expect(r.onClose).not.toHaveBeenCalled();
});

it("a start-granted drag that scrolls the list mid-gesture stays a scroll, even back at the top", () => {
  const r = startDrag(40);
  expect(r.moved).toBe(0);
  expect(r.onClose).not.toHaveBeenCalled();
});

it("a start-granted drag from the top strip still closes over a scrolled list", () => {
  const r = startDrag(undefined, { y0: 120, scrolledBefore: 60 });
  expect(r.moved).toBe(90);
  expect(r.onClose).toHaveBeenCalledTimes(1);
});
