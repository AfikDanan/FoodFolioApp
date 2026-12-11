jest.mock("expo-blur", () => ({ BlurView: ({ children }) => children || null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from "react";
import { AccessibilityInfo, Animated, Text } from "react-native";
import { render, fireEvent, screen, act } from "@testing-library/react-native";
import { Glass, PressableScale } from "../UI/glass";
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
  expect(navigation.navigate).toHaveBeenCalledWith("AddRecipe", { start, at: expect.any(Number) });
  expect(onClose).toHaveBeenCalled();
});
