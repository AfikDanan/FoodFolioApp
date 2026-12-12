jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from "react";
import { AccessibilityInfo } from "react-native";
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
