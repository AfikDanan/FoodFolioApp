// Generates docs/privacy-policy.md (the public web copy) from constants/privacyPolicy.js, so the two never drift.
//   node scripts/build-privacy-md.js          writes the file
//   require("./build-privacy-md").buildPrivacyMd()   returns the text (used by the sync test)
const fs = require("fs");
const path = require("path");

function loadPolicy() {
  // The constants file is an ES module; evaluate it without a bundler.
  const src = fs.readFileSync(path.join(__dirname, "..", "constants", "privacyPolicy.js"), "utf8");
  const names = [...src.matchAll(/export const (\w+)/g)].map((m) => m[1]);
  return new Function(`${src.replace(/export const/g, "const")}\nreturn { ${names.join(", ")} };`)();
}

function buildPrivacyMd() {
  const P = loadPolicy();
  const out = ["# מדיניות פרטיות", "", `גרסה ${P.POLICY_VERSION} · בתוקף מיום ${P.POLICY_EFFECTIVE}`, ""];
  for (const section of P.POLICY_SECTIONS) {
    out.push(`## ${section.title}`, "");
    for (const b of section.blocks) {
      if (b.p) out.push(b.p, "");
      else if (b.bullets) out.push(...b.bullets.map((x) => `- ${x}`), "");
      else if (b.providers) {
        out.push("| ספק | תפקיד | מה הוא מקבל | היכן |", "| --- | --- | --- | --- |");
        out.push(...b.providers.map((p) => `| ${p.name} | ${p.role} | ${p.gets} | ${p.where} |`), "");
      }
    }
  }
  return out.join("\n").replace(/\n+$/, "\n");
}

module.exports = { buildPrivacyMd };

if (require.main === module) {
  fs.writeFileSync(path.join(__dirname, "..", "docs", "privacy-policy.md"), buildPrivacyMd());
  console.log("docs/privacy-policy.md written");
}
