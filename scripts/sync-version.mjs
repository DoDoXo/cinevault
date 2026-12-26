import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const checkOnly = process.argv.includes("--check");
const versionFile = path.join(root, "version.json");
const meta = JSON.parse(fs.readFileSync(versionFile, "utf8"));
const version = String(meta.version || "").trim();
const versionCode = Number(meta.nativeVersionCode);
const assetVersion = Number(meta.assetVersion || versionCode);

if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`version.json 的 version 格式无效：${version}`);
}
if (!Number.isInteger(versionCode) || versionCode <= 0) {
  throw new Error(`version.json 的 nativeVersionCode 无效：${meta.nativeVersionCode}`);
}
if (!Number.isInteger(assetVersion) || assetVersion <= 0) {
  throw new Error(`version.json 的 assetVersion 无效：${meta.assetVersion}`);
}

const errors = [];

function checkOrWriteJson(rel, updater, verifier) {
  const file = path.join(root, rel);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  if (checkOnly) {
    verifier(data, rel);
    return;
  }
  updater(data);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

checkOrWriteJson(
  "package.json",
  (pkg) => { pkg.version = version; },
  (pkg, rel) => { if (pkg.version !== version) errors.push(`${rel}: version=${pkg.version} !== ${version}`); }
);

checkOrWriteJson(
  "package-lock.json",
  (lock) => {
    lock.version = version;
    if (lock.packages && lock.packages[""]) lock.packages[""].version = version;
  },
  (lock, rel) => {
    if (lock.version !== version) errors.push(`${rel}: version=${lock.version} !== ${version}`);
    if (lock.packages && lock.packages[""] && lock.packages[""].version !== version) {
      errors.push(`${rel}: packages[''].version=${lock.packages[""].version} !== ${version}`);
    }
  }
);

// 1) android/app/build.gradle
const gradlePath = path.join(root, "android/app/build.gradle");
const gradleOld = fs.readFileSync(gradlePath, "utf8");
const gradleNew = gradleOld
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
if (checkOnly) {
  if (gradleNew !== gradleOld) errors.push("android/app/build.gradle versionCode/versionName 与 version.json 不一致");
} else if (gradleNew !== gradleOld) {
  fs.writeFileSync(gradlePath, gradleNew);
}

// 2) assets/*.js ESM ?v= 与版本号统一
const assetFiles = fs.readdirSync(path.join(root, "assets")).filter((f) => f.endsWith(".js"));
for (const fname of assetFiles) {
  const p = path.join(root, "assets", fname);
  const oldTxt = fs.readFileSync(p, "utf8");
  let newTxt = oldTxt.replace(/((?:\.\/|assets\/)[A-Za-z0-9._-]+\.(?:js|css))\?v=\d+/g, `$1?v=${assetVersion}`);
  if (fname.startsWith("index-")) {
    newTxt = newTxt.replace(/const CV_CUR_VER="[^"]+"/, `const CV_CUR_VER="${version}"`);
    newTxt = newTxt.replace(/（当前 v\d+\.\d+\.\d+）/g, `（当前 v${version}）`);
  }
  if (fname.startsWith("Player-")) {
    newTxt = newTxt.replace(/幕境 LUMIÈRE · v\d+\.\d+\.\d+/g, `幕境 LUMIÈRE · v${version}`);
  }
  if (fname.startsWith("Settings-")) {
    newTxt = newTxt.replace(/Liquid Glass UI · v\d+\.\d+\.\d+/g, `Liquid Glass UI · v${version}`);
    newTxt = newTxt.replace(/当前已是最新版本（v\d+\.\d+\.\d+）/g, `当前已是最新版本（v${version}）`);
    newTxt = newTxt.replace(/版本 \d+\.\d+\.\d+ · React/g, `版本 ${version} · React`);
  }
  if (checkOnly) {
    if (newTxt !== oldTxt) errors.push(`assets/${fname} 的资源 ?v= 或版本号未与 version.json 对齐`);
  } else if (newTxt !== oldTxt) {
    fs.writeFileSync(p, newTxt);
  }
}

// 3) index.html 资源 ?v= 统一（保留 icons ?v=2）
const indexPath = path.join(root, "index.html");
const indexOld = fs.readFileSync(indexPath, "utf8");
const indexNew = indexOld.replace(/(assets\/[A-Za-z0-9._-]+\.(?:js|css))\?v=\d+/g, `$1?v=${assetVersion}`);
if (checkOnly) {
  if (indexNew !== indexOld) errors.push("index.html 中 assets/* ?v= 未对齐");
} else if (indexNew !== indexOld) {
  fs.writeFileSync(indexPath, indexNew);
}

// 4) sw.js SHELL 与 index.html 资源一致性检查/对齐
const swPath = path.join(root, "sw.js");
const swOld = fs.readFileSync(swPath, "utf8");
const swNew = swOld.replace(/(assets\/[A-Za-z0-9._-]+\.(?:js|css))\?v=\d+/g, `$1?v=${assetVersion}`);
if (checkOnly) {
  if (swNew !== swOld) errors.push("sw.js 中 assets/* ?v= 未对齐");
} else if (swNew !== swOld) {
  fs.writeFileSync(swPath, swNew);
}

// 始终校验：index.html 引用的所有本地文件存在，且核心 JS/CSS 全部写入 sw.js SHELL
const curIndex = checkOnly ? indexOld : indexNew;
const curSw = checkOnly ? swOld : swNew;
const swShellMatch = curSw.match(/const\s+SHELL\s*=\s*\[([\s\S]*?)\]/);
const swShellStr = swShellMatch ? swShellMatch[1] : "";
for (const m of curIndex.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) {
  const fullRef = m[1];
  const relPath = fullRef.replace(/^\.\//, "").replace(/\?.*$/, "");
  if (!fs.existsSync(path.join(root, relPath))) {
    errors.push(`index.html 引用了不存在的文件: ${relPath}`);
  }
  if (/\.(?:js|css)(?:\?|$)/i.test(fullRef) && !swShellStr.includes(`'${fullRef}'`) && !swShellStr.includes(`"${fullRef}"`)) {
    errors.push(`sw.js SHELL 遗漏了入口资源: ${fullRef}`);
  }
}

if (errors.length) {
  console.error("Version/Asset consistency check failed:\n- " + errors.join("\n- "));
  process.exit(1);
}

console.log(
  checkOnly
    ? `Verified version ${version} (nativeVersionCode ${versionCode}, assetVersion ${assetVersion}) across all manifests, ESM imports, index.html and sw.js.`
    : `Synced version ${version} (nativeVersionCode ${versionCode}, assetVersion ${assetVersion}) to package.json, package-lock.json, build.gradle, assets/*.js, index.html and sw.js.`
);
