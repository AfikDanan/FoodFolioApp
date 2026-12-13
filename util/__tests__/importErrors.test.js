import { errorFor, IMPORT_ERRORS, socialKind, sourceName } from "../importErrors";

it("gives the copy for a code and falls back to the generic failure", () => {
  expect(errorFor("network").title).toBe("אין חיבור לשרת");
  expect(errorFor("nope")).toBe(IMPORT_ERRORS.failed);
  expect(errorFor(undefined)).toBe(IMPORT_ERRORS.failed);
});

it("names the source of a link", () => {
  expect(socialKind("https://www.instagram.com/reel/x/")).toBe("instagram");
  expect(socialKind("https://vm.tiktok.com/abc")).toBe("tiktok");
  expect(socialKind("https://example.com/instagram.com")).toBeNull();
  expect(socialKind("not a link")).toBeNull();
  expect(sourceName("https://instagram.com/p/1")).toBe("מאינסטגרם");
  expect(sourceName("https://www.tiktok.com/@a/video/1")).toBe("מטיקטוק");
  expect(sourceName("https://example.com/cake")).toBe("מהקישור");
});
