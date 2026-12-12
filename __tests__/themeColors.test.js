// Guard: every colour value lives in constants/theme.js (the palette). Screens and components use the G role tokens.
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const HEX = /["'`]#[0-9a-fA-F]{3,8}["'`]/;
const RGB = /\brgba?\(/;
const CSS_HEX = /:\s*#[0-9a-fA-F]{3,8}\b/; // unquoted, inside CSS template strings

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" || e.name === "node_modules" ? [] : walk(p);
    return e.name.endsWith(".js") ? [p] : [];
  });
}

const files = [
  ...walk(path.join(ROOT, "screens")),
  ...walk(path.join(ROOT, "components")),
  ...walk(path.join(ROOT, "util")),
  path.join(ROOT, "App.js"),
];

it("scans a sensible set of files", () => {
  expect(files.length).toBeGreaterThan(20);
});

it("has no hex or rgb(a) colour literals outside constants/theme.js", () => {
  const offenders = [];
  files.forEach((f) => {
    fs.readFileSync(f, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (HEX.test(line) || RGB.test(line) || CSS_HEX.test(line)) offenders.push(`${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`);
      });
  });
  expect(offenders).toEqual([]);
});
