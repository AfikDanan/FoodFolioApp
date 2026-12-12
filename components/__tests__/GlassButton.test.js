jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

import React from "react";
import { StyleSheet, AccessibilityInfo } from "react-native";
import { render, waitFor } from "@testing-library/react-native";
import { GlassButton } from "../UI/glass";
import { G } from "../../constants/theme";

it("puts layout style (alignSelf) on the outer pressable and looks on the glass", () => {
  const { getByLabelText, getByTestId } = render(
    <GlassButton icon="close" accessibilityLabel="x" style={{ alignSelf: "flex-start", opacity: 0.5 }} />
  );
  const outer = StyleSheet.flatten(getByLabelText("x").props.style);
  expect(outer.alignSelf).toBe("flex-start");
  expect(outer.opacity).toBeUndefined();
  const inner = StyleSheet.flatten(getByTestId("pressable-scale-inner").props.children.props.style);
  expect(inner.alignSelf).toBeUndefined();
  expect(inner.opacity).toBe(0.5);
});

it("uses a light label on the solid dark fallback of clear when transparency is reduced", async () => {
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(true);
  const { getByText } = render(<GlassButton label="חיפוש" variant="clear" />);
  await waitFor(() => expect(StyleSheet.flatten(getByText("חיפוש").props.style).color).toBe(G.onDark));
});

it("uses a dark label on clear glass normally", () => {
  jest.spyOn(AccessibilityInfo, "isReduceTransparencyEnabled").mockResolvedValue(false);
  const { getByText } = render(<GlassButton label="חיפוש" variant="clear" />);
  expect(StyleSheet.flatten(getByText("חיפוש").props.style).color).not.toBe(G.onDark);
});
