jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));

import React from "react";
import { AccessibilityInfo, Modal, Text } from "react-native";
import { render, screen, fireEvent, act } from "@testing-library/react-native";
import { Toggle, Checkbox, Chip, Stepper, Sheet, EmptyState, ToastProvider, useToast } from "../UI/kit";

const flat = (st) => Object.assign({}, ...[st].flat(5).filter(Boolean));
// Touch target = the view's own size plus its hitSlop on each axis.
const target = (node) => {
  const st = flat(node.props.style);
  const s = node.props.hitSlop || {};
  const slop = typeof s === "number" ? { top: s, bottom: s, left: s, right: s } : s;
  return { w: st.width + (slop.left || 0) + (slop.right || 0), h: st.height + (slop.top || 0) + (slop.bottom || 0) };
};

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() });
});
afterEach(() => jest.restoreAllMocks());

describe("Toggle", () => {
  it("is a switch with its state and label, and a 44pt target", () => {
    render(<Toggle on onPress={jest.fn()} label="שמירה" />);
    const sw = screen.getByRole("switch");
    expect(sw.props.accessibilityState).toMatchObject({ checked: true });
    expect(sw.props.accessibilityLabel).toBe("שמירה");
    expect(target(sw).h).toBeGreaterThanOrEqual(44);
  });
});

describe("Checkbox", () => {
  it("is a checkbox with its state and label, and a 44pt target", () => {
    render(<Checkbox checked={false} onPress={jest.fn()} label="חלב" />);
    const cb = screen.getByRole("checkbox");
    expect(cb.props.accessibilityState).toMatchObject({ checked: false });
    expect(cb.props.accessibilityLabel).toBe("חלב");
    const t = target(cb);
    expect(Math.min(t.w, t.h)).toBeGreaterThanOrEqual(44);
  });
});

describe("Chip", () => {
  it("is a button that reports selected, labelled by its text, with a 44pt target", () => {
    render(<Chip label="מהיר" on onPress={jest.fn()} />);
    const chip = screen.getByRole("button", { name: "מהיר" });
    expect(chip.props.accessibilityState).toMatchObject({ selected: true });
    expect(target(chip).h).toBeGreaterThanOrEqual(44);
  });
});

describe("Stepper", () => {
  it("has labelled 44pt buttons that call onChange and disable at the limits", () => {
    const onChange = jest.fn();
    render(<Stepper value={1} onChange={onChange} min={1} max={5} />);
    const dec = screen.getByRole("button", { name: "הפחתה" });
    const inc = screen.getByRole("button", { name: "הוספה" });
    expect(dec.props.accessibilityState).toMatchObject({ disabled: true });
    expect(inc.props.accessibilityState).toMatchObject({ disabled: false });
    expect(Math.min(target(dec).w, target(dec).h)).toBeGreaterThanOrEqual(44);
    expect(Math.min(target(inc).w, target(inc).h)).toBeGreaterThanOrEqual(44);
    fireEvent.press(inc);
    expect(onChange).toHaveBeenCalledWith(2);
  });
});

describe("Sheet", () => {
  it("covers the status and navigation bars", async () => {
    render(<Sheet visible onClose={jest.fn()}><Text>inside</Text></Sheet>);
    await act(async () => {});
    const modal = screen.UNSAFE_getByType(Modal);
    expect(modal.props.statusBarTranslucent).toBe(true);
    expect(modal.props.navigationBarTranslucent).toBe(true);
  });

  it("shows a toast above its content (inside the Modal)", async () => {
    let show;
    const Grab = () => {
      show = useToast();
      return null;
    };
    render(
      <ToastProvider>
        <Grab />
        <Sheet visible onClose={jest.fn()}><Text>inside</Text></Sheet>
      </ToastProvider>
    );
    await act(async () => {});
    act(() => show("נשמר"));
    const modal = screen.UNSAFE_getByType(Modal);
    expect(modal.findByProps({ children: "נשמר" })).toBeTruthy();
  });

  it("does not slide when Reduce Motion is on", async () => {
    AccessibilityInfo.isReduceMotionEnabled.mockResolvedValue(true);
    render(<Sheet visible onClose={jest.fn()}><Text>inside</Text></Sheet>);
    await act(async () => {});
    let node = screen.getByTestId("sheet-drag");
    while (node && !flat(node.props.style).transform) node = node.parent;
    expect(flat(node.props.style).transform).toEqual([{ translateY: 0 }]);
  });
});

describe("EmptyState", () => {
  it("shows its text and extra actions", () => {
    render(<EmptyState text="עדיין אין מתכונים"><Text>פעולה</Text></EmptyState>);
    expect(screen.getByText("עדיין אין מתכונים")).toBeTruthy();
    expect(screen.getByText("פעולה")).toBeTruthy();
  });
});
