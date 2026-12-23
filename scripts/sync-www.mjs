import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const out = path.join(root, "www");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const items = [
  ".nojekyll",
  "index.html",
  "offline.html",
  "manifest.webmanifest",
  "version.json",
  "sw.js",
  "assets",
  "icons"
];

for (const item of items) {
  const src = path.join(root, item);
  if (!fs.existsSync(src)) continue;
  fs.cpSync(src, path.join(out, item), { recursive: true });
}
console.log("Synced static web assets into www/");
