import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import Button from "../UI/Button";
import { G } from "../../constants/theme";

it("primary is the teal fill with white text, not the text colour", () => {
  const onPress = jest.fn();
  const screen = render(<Button title="מבשלים עכשיו" onPress={onPress} testID="b" />);
  const tree = JSON.stringify(screen.toJSON());
  expect(tree).toContain(`"backgroundColor":"${G.primary}"`);
  expect(tree).toContain(`"color":"${G.onPrimary}"`);
  expect(G.primary).not.toBe(G.label);
  fireEvent.press(screen.getByText("מבשלים עכשיו"));
  expect(onPress).toHaveBeenCalled();
});

it("loading blocks presses and reports busy", () => {
  const onPress = jest.fn();
  const screen = render(<Button title="שמירה" loading onPress={onPress} testID="b" />);
  fireEvent.press(screen.getByTestId("b"));
  expect(onPress).not.toHaveBeenCalled();
  expect(screen.getByTestId("b").props.accessibilityState).toMatchObject({ disabled: true, busy: true });
});

it("disabled blocks presses", () => {
  const onPress = jest.fn();
  const screen = render(<Button title="המשך" disabled onPress={onPress} testID="b" />);
  fireEvent.press(screen.getByTestId("b"));
  expect(onPress).not.toHaveBeenCalled();
});
