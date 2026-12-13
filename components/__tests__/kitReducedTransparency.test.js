jest.mock("expo-blur", () => ({ BlurView: (p) => require("react").createElement("BlurMock", p) }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("../../util/shopping", () => ({ useUncheckedCount: () => 0 }));
jest.mock("../../screens/HomeScreen", () => () => null);
jest.mock("../../screens/AllRecipesScreen", () => () => null);
jest.mock("../../screens/MealPlanningScreen", () => () => null);
jest.mock("../../screens/ShoppingListScreen", () => () => null);

import React from "react";
import { AccessibilityInfo } from "react-native";
import { render, act } from "@testing-library/react-native";
import NutritionCard from "../NutritionCard";
import { AddMenu } from "../MyTabs";

// Glass draws its own BlurView when transparency is allowed, so count only the scrim's (intensity 20).
const scrimBlurs = (root) => root.UNSAFE_queryAllByType("BlurMock").filter((n) => n.props.intensity === 20);

const setReduced = (v) => {
  jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(v);
  jest.spyOn(AccessibilityInfo, "addEventListener").mockReturnValue({ remove: jest.fn() });
};
afterEach(() => jest.restoreAllMocks());

const state = { status: "ready", value: { per_serving: { calories: 1 }, total: { calories: 4 } } };
const card = () => (
  <NutritionCard visible onClose={jest.fn()} bottom={10} state={state} servings={4} always={false} onAlwaysChange={jest.fn()} onRetry={jest.fn()} />
);
const menu = () => <AddMenu visible onClose={jest.fn()} navigation={{ navigate: jest.fn() }} bottom={10} />;

describe.each([["NutritionCard", card], ["AddMenu", menu]])("%s scrim", (_, ui) => {
  it("blurs the page when transparency is allowed", async () => {
    setReduced(false);
    const r = render(ui());
    await act(async () => {});
    expect(scrimBlurs(r).length).toBe(1);
  });
  it("is a plain scrim when Reduce Transparency is on", async () => {
    setReduced(true);
    const r = render(ui());
    await act(async () => {});
    expect(scrimBlurs(r).length).toBe(0);
  });
});
