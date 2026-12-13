import React from "react";
import { render } from "@testing-library/react-native";
import PrivacyPolicyContent from "../PrivacyPolicyContent";
import { POLICY_SECTIONS, POLICY_VERSION } from "../../constants/privacyPolicy";

let mockPrefs = { privacyConsent: null };
jest.mock("../../util/prefs", () => ({ usePrefs: () => mockPrefs, getPrefs: () => mockPrefs }));

it("renders every section title, the version line and the providers", () => {
  mockPrefs = { privacyConsent: null };
  const screen = render(<PrivacyPolicyContent />);
  for (const s of POLICY_SECTIONS) expect(screen.getByText(s.title)).toBeTruthy();
  expect(screen.getByText(new RegExp(`^גרסה ${POLICY_VERSION} · בתוקף מיום`))).toBeTruthy();
  expect(screen.getAllByText(/OpenAI/).length).toBeGreaterThan(0);
  expect(screen.queryByText(/אישרתם גרסה זו/)).toBeNull();
});

it("shows the approval banner for the current version only", () => {
  mockPrefs = { privacyConsent: { version: POLICY_VERSION, at: "2026-12-13T10:00:00.000Z" } };
  const a = render(<PrivacyPolicyContent />);
  expect(a.getByText("אישרתם גרסה זו ב-13.12.2026")).toBeTruthy();
  a.unmount();
  mockPrefs = { privacyConsent: { version: "0.1", at: "2026-12-13T10:00:00.000Z" } };
  const b = render(<PrivacyPolicyContent />);
  expect(b.queryByText(/אישרתם גרסה זו/)).toBeNull();
});

it("links to the public web copy of the policy", () => {
  const { Linking } = require("react-native");
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  mockPrefs = { privacyConsent: null };
  const screen = render(<PrivacyPolicyContent />);
  const { fireEvent } = require("@testing-library/react-native");
  fireEvent.press(screen.getByText("afikdanan.github.io/FoodFolioApp/privacy/"));
  expect(open).toHaveBeenCalledWith("https://afikdanan.github.io/FoodFolioApp/privacy/");
  expect(screen.getAllByText(/afikdanan@gmail\.com/).length).toBeGreaterThan(0);
});
