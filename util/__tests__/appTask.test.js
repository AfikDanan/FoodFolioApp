jest.mock("react-native", () => ({ Platform: { OS: "android" } }));
jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));

it("is safe when the native module is missing (Expo Go, web, tests)", () => {
  const { requireOptionalNativeModule } = require("expo");
  requireOptionalNativeModule.mockReturnValue(null);
  const { moveToBack, canMoveToBack } = require("../appTask");
  expect(canMoveToBack()).toBe(false);
  expect(moveToBack()).toBe(false);
});

it("calls the native moveToBack on Android", () => {
  jest.resetModules();
  const moveToBack = jest.fn(() => true);
  require("expo").requireOptionalNativeModule.mockReturnValue({ moveToBack });
  const app = require("../appTask");
  expect(app.canMoveToBack()).toBe(true);
  expect(app.moveToBack()).toBe(true);
  expect(moveToBack).toHaveBeenCalled();
});

it("does not look for the module on iOS", () => {
  jest.resetModules();
  require("react-native").Platform.OS = "ios";
  const { requireOptionalNativeModule } = require("expo");
  requireOptionalNativeModule.mockClear();
  const app = require("../appTask");
  expect(app.moveToBack()).toBe(false);
  expect(requireOptionalNativeModule).not.toHaveBeenCalled();
});
