import { G } from "../../constants/theme";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgba = (s) => {
  const m = s.match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  return { rgb: [+m[1], +m[2], +m[3]], a: +m[4] };
};
const lum = (rgb) => {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// contrast of a translucent text colour laid over an opaque background
const contrast = (text, bg) => {
  const { rgb, a } = rgba(text);
  const b = hex(bg);
  const mixed = rgb.map((v, i) => v * a + b[i] * (1 - a));
  const [hi, lo] = [lum(mixed), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("text contrast on the app background and cards", () => {
  it.each([["bg", G.bg], ["surface", G.surface]])("label2 reads at 4.5:1 on %s", (_, bg) => {
    expect(contrast(G.label2, bg)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([["bg", G.bg], ["surface", G.surface]])("label3 reaches 3:1 on %s", (_, bg) => {
    expect(contrast(G.label3, bg)).toBeGreaterThanOrEqual(3);
  });
});
