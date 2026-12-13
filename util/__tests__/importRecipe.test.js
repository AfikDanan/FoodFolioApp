import * as FileSystem from "expo-file-system/legacy";
import { apiPost } from "../api";
import {
  importFromPdf,
  importFromText,
  importFromUrl,
  normalizeUrl,
  sameSource,
  MAX_TEXT_CHARS,
} from "../importRecipe";

jest.mock("expo-image-manipulator", () => ({ manipulateAsync: jest.fn(), SaveFormat: { JPEG: "jpeg" } }));
jest.mock("expo-file-system/legacy", () => ({ getInfoAsync: jest.fn(), readAsStringAsync: jest.fn() }));
jest.mock("../database", () => ({ getInstallId: jest.fn() }));
jest.mock("../api", () => ({
  ...jest.requireActual("../api"),
  apiPost: jest.fn(),
}));

const recipe = { recipe: { title: "t", ingredients: [], steps: [] } };

beforeEach(() => jest.clearAllMocks());

describe("importFromPdf", () => {
  it("checks the file size before reading it into memory", async () => {
    FileSystem.getInfoAsync.mockResolvedValue({ exists: true, size: 50_000_000 });
    await expect(importFromPdf("file://big.pdf")).rejects.toMatchObject({ code: "too-large" });
    expect(FileSystem.readAsStringAsync).not.toHaveBeenCalled();
  });

  it("reads and sends a small file", async () => {
    FileSystem.getInfoAsync.mockResolvedValue({ exists: true, size: 1000 });
    FileSystem.readAsStringAsync.mockResolvedValue("abc");
    apiPost.mockResolvedValue({ recipes: [recipe.recipe] });
    const out = await importFromPdf("file://a.pdf", ["x"]);
    expect(out).toHaveLength(1);
    expect(apiPost.mock.calls[0][1]).toEqual({ pdf: "abc", categories: ["x"] });
  });

  it("calls a rejected PDF a bad file", async () => {
    FileSystem.getInfoAsync.mockResolvedValue({ exists: true, size: 1000 });
    FileSystem.readAsStringAsync.mockResolvedValue("abc");
    const { ApiError } = jest.requireActual("../api");
    apiPost.mockRejectedValue(new ApiError("bad-request", "x"));
    await expect(importFromPdf("file://a.pdf")).rejects.toMatchObject({ code: "bad-file" });
  });
});

describe("normalizeUrl", () => {
  it("adds https:// to a bare domain", () => {
    expect(normalizeUrl(" www.example.com/cake ")).toBe("https://www.example.com/cake");
  });
  it("leaves a full link alone", () => {
    expect(normalizeUrl("http://a.com/x")).toBe("http://a.com/x");
    expect(normalizeUrl("https://a.com/x")).toBe("https://a.com/x");
  });
});

describe("sameSource", () => {
  it("ignores scheme, www, trailing slash, hash and case", () => {
    expect(sameSource("http://www.Example.com/cake/#top", "https://example.com/cake")).toBe(true);
    expect(sameSource("https://example.com/a", "https://example.com/b")).toBe(false);
    expect(sameSource(null, "https://example.com/a")).toBe(false);
  });
});

describe("text and link limits", () => {
  it("rejects text over the cap with a clear code", async () => {
    await expect(importFromText("א".repeat(MAX_TEXT_CHARS + 1))).rejects.toMatchObject({ code: "text-too-long" });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("sends a bare domain as an https link", async () => {
    apiPost.mockResolvedValue(recipe);
    await importFromUrl("example.com/cake");
    expect(apiPost.mock.calls[0][1].url).toBe("https://example.com/cake");
  });

  it("forwards the abort signal", async () => {
    apiPost.mockResolvedValue(recipe);
    const { signal } = new AbortController();
    await importFromText("מתכון ארוך מספיק", [], { signal });
    expect(apiPost.mock.calls[0][2]).toEqual({ signal });
  });
});
