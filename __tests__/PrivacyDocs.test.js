const fs = require("fs");
const path = require("path");
const { buildPrivacyMd, buildPrivacyHtml } = require("../scripts/build-privacy-md");

it("docs/privacy-policy.md equals the text generated from constants/privacyPolicy.js", () => {
  const committed = fs.readFileSync(path.join(__dirname, "..", "docs", "privacy-policy.md"), "utf8");
  expect(committed).toBe(buildPrivacyMd()); // run: node scripts/build-privacy-md.js
});

it("docs/privacy/index.html (the GitHub Pages copy) equals the generated page", () => {
  const committed = fs.readFileSync(path.join(__dirname, "..", "docs", "privacy", "index.html"), "utf8");
  expect(committed).toBe(buildPrivacyHtml()); // run: node scripts/build-privacy-md.js
  expect(committed).not.toMatch(/\[[^\]]*(שם|כתובת|תאריך)[^\]]*\]/); // no placeholder left
});
