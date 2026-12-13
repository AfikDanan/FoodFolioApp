// Generates the public copies of the privacy policy from constants/privacyPolicy.js, so they never drift:
//   docs/privacy-policy.md     Markdown, for the repo
//   docs/privacy/index.html    the RTL web page served by GitHub Pages (PRIVACY_URL), for the store listings
//   node scripts/build-privacy-md.js                 writes both files
//   require("./build-privacy-md").buildPrivacyMd() / buildPrivacyHtml()   return the text (used by the sync test)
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

// Colours come from the app's palette in constants/theme.js, never typed here.
function palette() {
  const src = fs.readFileSync(path.join(__dirname, "..", "constants", "theme.js"), "utf8");
  const pick = (name) => src.match(new RegExp(`\\b${name}: "(#[0-9A-Fa-f]{6})"`))[1];
  return { primary: pick("teal"), bg: pick("paper"), ink: pick("ink"), surface: pick("white"), soft: pick("tealSoft") };
}

const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function buildPrivacyHtml() {
  const P = loadPolicy();
  const C = palette();
  const body = [];
  for (const section of P.POLICY_SECTIONS) {
    body.push(`<h2>${esc(section.title)}</h2>`);
    for (const b of section.blocks) {
      if (b.p) body.push(`<p>${esc(b.p)}</p>`);
      else if (b.bullets) body.push(`<ul>${b.bullets.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`);
      else if (b.providers) {
        body.push(
          `<table><thead><tr><th>ספק</th><th>תפקיד</th><th>מה הוא מקבל</th><th>היכן</th></tr></thead><tbody>${b.providers
            .map((p) => `<tr><td>${esc(p.name)}</td><td>${esc(p.role)}</td><td>${esc(p.gets)}</td><td>${esc(p.where)}</td></tr>`)
            .join("")}</tbody></table>`
        );
      }
    }
  }
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>מדיניות פרטיות – FoodFolio</title>
<style>
body{margin:0;background:${C.bg};color:${C.ink};font:16px/1.7 system-ui,-apple-system,"Segoe UI",Arial,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 20px 64px}
h1{font-size:30px;margin:0 0 4px}
.meta{opacity:.65;margin:0 0 24px}
h2{font-size:19px;margin:28px 0 6px}
a{color:${C.primary}}
table{width:100%;border-collapse:collapse;background:${C.surface};font-size:14px}
th,td{text-align:right;padding:8px 10px;border-bottom:1px solid ${C.soft}}
th{background:${C.soft}}
</style>
</head>
<body>
<main>
<h1>מדיניות פרטיות – FoodFolio</h1>
<p class="meta">גרסה ${esc(P.POLICY_VERSION)} · בתוקף מיום ${esc(P.POLICY_EFFECTIVE)}</p>
${body.join("\n")}
</main>
</body>
</html>
`;
}

module.exports = { buildPrivacyMd, buildPrivacyHtml };

if (require.main === module) {
  const docs = path.join(__dirname, "..", "docs");
  fs.writeFileSync(path.join(docs, "privacy-policy.md"), buildPrivacyMd());
  fs.mkdirSync(path.join(docs, "privacy"), { recursive: true });
  fs.writeFileSync(path.join(docs, "privacy", "index.html"), buildPrivacyHtml());
  console.log("docs/privacy-policy.md and docs/privacy/index.html written");
}
