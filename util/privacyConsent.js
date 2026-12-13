import { POLICY_VERSION } from "../constants/privacyPolicy";
import { getPrefs, savePrefs } from "./prefs";

// Which version of the privacy policy the person approved, and when: { version, at } in prefs.privacyConsent.
// Until they approve the current version nothing leaves the device (telemetry, background imports).

export const hasConsent = (prefs = getPrefs()) => prefs?.privacyConsent?.version === POLICY_VERSION;
export const needsConsent = (prefs = getPrefs()) => !hasConsent(prefs);
// Approved an older version before: shown "we updated the policy" instead of the first-run text.
export const isReconsent = (prefs = getPrefs()) => !!prefs?.privacyConsent && needsConsent(prefs);

// Saves the approval and the usage-data choice together.
export const acceptPolicy = ({ telemetry }) =>
  savePrefs({ privacyConsent: { version: POLICY_VERSION, at: new Date().toISOString() }, telemetry: telemetry !== false });

// "dd.mm.yyyy" in the phone's local time.
export function formatConsentDate(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}
