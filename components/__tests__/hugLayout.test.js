// Pressables, glass surfaces and sheets must be as tall as their content on the phone.
// Regression (AFI-16): `flexGrow: 1` on an auto-height child makes React Native stretch it over all the free height while
// measuring. The picker's 44pt back button became a screen-tall one and pushed the title and the recipes off the screen.
jest.setTimeout(30000);
jest.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock("expo-blur", () => ({ BlurView: () => null }));
jest.mock("expo-linear-gradient", () => ({ LinearGradient: () => null }));
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

import React from "react";
import { Dimensions, View } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { Glass, GlassButton, GlassSheet, PressableScale } from "../UI/glass";
import { nativeLayout, layoutOf } from "../../testing/nativeLayout";

const WIN = { width: 393, height: 852 };
beforeEach(() => jest.spyOn(Dimensions, "get").mockReturnValue({ ...WIN, scale: 2, fontScale: 1 }));
afterEach(() => jest.restoreAllMocks());

const Page = ({ children }) => (
  <View style={{ flex: 1 }}>
    <View>{children}</View>
  </View>
);
const Box = (props) => <View testID="box" style={{ width: 44, height: 44 }} {...props} />;
const frames = async (...ids) => {
  const L = await nativeLayout(screen.toJSON(), WIN);
  return ids.map((id) => layoutOf(L, screen.getByTestId(id)).frame);
};

it("a glass button in a page header is 44pt, not screen-tall or screen-wide", async () => {
  render(<Page><GlassButton testID="back" icon="close" accessibilityLabel="x" style={{ alignSelf: "flex-start" }} /></Page>);
  const [back] = await frames("back");
  expect(back).toMatchObject({ width: 44, height: 44 });
});

it.each([
  ["no size", {}, 44],
  ["height", { height: 80 }, 80],
  ["minHeight", { minHeight: 54 }, 54],
  ["width", { width: 120 }, 44],
])("PressableScale with %s: the painted view fills the pressable and no more", async (_n, style, height) => {
  render(<Page><PressableScale testID="press" style={style}><Box /></PressableScale></Page>);
  const [press, inner] = await frames("press", "pressable-scale-inner");
  expect(press.height).toBe(height);
  expect(inner).toMatchObject({ width: press.width, height: press.height });
});

it("PressableScale with flex: 1 fills its share of a row and the row's height", async () => {
  render(
    <Page>
      <View style={{ flexDirection: "row" }}>
        <PressableScale testID="press" style={{ flex: 1 }}><Box /></PressableScale>
        <View style={{ width: 93, height: 120 }} />
      </View>
    </Page>
  );
  const [press, inner] = await frames("press", "pressable-scale-inner");
  expect(press).toMatchObject({ width: 300, height: 120 });
  expect(inner).toMatchObject({ width: 300, height: 120 });
});

// off the stretch axis (alignSelf, or a parent that centres) is where React Native stretches a growing child
it.each([["alignSelf", { alignSelf: "flex-start" }], ["centred parent", {}]])("hugs its content off the stretch axis (%s)", async (_n, style) => {
  render(
    <Page>
      <View style={{ alignItems: "center" }}>
        <PressableScale testID="press" style={style}><Box /></PressableScale>
        <Glass testID="glass" style={style}><View style={{ width: 44, height: 44 }} /></Glass>
      </View>
    </Page>
  );
  const [press, glass] = await frames("press", "glass");
  expect(press).toMatchObject({ width: 44, height: 44 });
  expect(glass).toMatchObject({ width: 44, height: 44 }); // blur variant: the border is a layer, not part of the frame
});

it("Glass hugs its content", async () => {
  render(<Page><Glass testID="glass" style={{ padding: 12 }}><Box /></Glass></Page>);
  const [glass] = await frames("glass");
  expect(glass.height).toBeLessThanOrEqual(44 + 24 + 2);
});

it("a GlassSheet without a height hugs its content at the bottom of the screen", async () => {
  render(<GlassSheet visible onClose={jest.fn()}><Box /></GlassSheet>);
  const [sheet, box] = await frames("sheet-drag", "box");
  expect(sheet.height).toBeLessThan(100);
  expect(box.y).toBeGreaterThan(WIN.height - 150);
});

it("a GlassSheet never grows past the screen and its content can shrink", async () => {
  render(<GlassSheet visible onClose={jest.fn()}><View style={{ flexShrink: 1 }}><View style={{ height: 2000 }} /></View></GlassSheet>);
  const [sheet] = await frames("sheet-drag");
  expect(sheet.y).toBeGreaterThanOrEqual(47);
  expect(sheet.y + sheet.height).toBeLessThanOrEqual(WIN.height);
});
