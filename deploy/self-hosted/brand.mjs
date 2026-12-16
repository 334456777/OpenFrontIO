// Gives a public build its own primary title, in the build copy only.
//
//   OPENFRONT_BASE_PATH=/openfrontio/ \
//     node deploy/self-hosted/brand.mjs <buildDir> <zhTitle> <enTitle>
//
// OPENFRONT_BASE_PATH (the same variable the Vite build reads; an argument
// starting with "/" would be rewritten by Git Bash) also points the
// installed app's start URL at the sub-path deployment.
//
// OpenFront's AGPL section 7(c) term: modified versions must not use
// "OpenFront" as their primary title or imply official endorsement. So the
// page title, the share/SEO metadata and the installed-app name carry this
// fork's own name, with OpenFront credited as the origin. The copyright line
// "© OpenFront and Contributors" (section 7(b)) is left untouched.

import fs from "node:fs";
import path from "node:path";

const [dir, zhTitle, enTitle] = process.argv.slice(2);
const basePath = process.env.OPENFRONT_BASE_PATH ?? "/";
if (!dir || !zhTitle || !enTitle) {
  console.error("usage: brand.mjs <buildDir> <zhTitle> <enTitle>");
  process.exit(2);
}

const zhTab = `${zhTitle}（基于 OpenFront 的非官方修改版）`;
const enTab = `${enTitle} (unofficial OpenFront fork)`;

// Tab title (main.title) in every language file.
const langDir = path.join(dir, "resources/lang");
let langs = 0;
for (const f of fs.readdirSync(langDir).filter((f) => f.endsWith(".json"))) {
  const p = path.join(langDir, f);
  const j = JSON.parse(fs.readFileSync(p, "utf8"));
  if (!j.main || typeof j.main !== "object") continue;
  j.main.title = f.startsWith("zh") ? zhTab : enTab;
  fs.writeFileSync(p, JSON.stringify(j, null, 2) + "\n");
  langs++;
}

function replaceOnce(file, from, to) {
  const p = path.join(dir, file);
  const s = fs.readFileSync(p, "utf8");
  if (!s.includes(from)) throw new Error(`${file}: "${from}" not found`);
  fs.writeFileSync(p, s.replace(from, to));
}

// index.html: the pre-translation <title>, Open Graph title, JSON-LD name.
replaceOnce("index.html", ">OpenFront (ALPHA)</title>", `>${zhTab}</title>`);
replaceOnce(
  "index.html",
  '<meta property="og:title" content="OpenFront - Battle Royale" />',
  `<meta property="og:title" content="${zhTitle} · ${enTitle}（基于 OpenFront）" />`,
);
replaceOnce("index.html", '"name": "OpenFront",', `"name": "${zhTitle}",`);

// Installed web-app name.
const manifestPath = path.join(dir, "resources/manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
manifest.name = `${zhTitle}（基于 OpenFront）`;
manifest.short_name = zhTitle;
manifest.lang = "zh-CN";
manifest.start_url = basePath;
manifest.id = basePath;
manifest.scope = basePath;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");

console.log(`branded ${langs} language files, index.html and manifest.json`);
