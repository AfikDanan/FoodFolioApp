import { errorFor, IMPORT_ERRORS, sheetTextFor, socialKind, sourceName } from "../importErrors";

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

it("sheetTextFor prefers `later` and falls back to sub", () => {
  expect(sheetTextFor("network")).toBe(IMPORT_ERRORS.network.sub);
  expect(sheetTextFor("nope")).toBe(IMPORT_ERRORS.failed.sub);
  expect(sheetTextFor("needs-caption")).toBe(IMPORT_ERRORS["needs-caption"].later);
});

it("no `later` text refers to \"כאן\", and no sheet text does", () => {
  for (const [code, e] of Object.entries(IMPORT_ERRORS)) {
    if (e.later) expect(e.later).not.toContain("כאן");
    expect(sheetTextFor(code)).not.toContain("כאן");
  }
});
