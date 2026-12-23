import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const versionFile = path.join(root, "version.json");
const meta = JSON.parse(fs.readFileSync(versionFile, "utf8"));
const version = String(meta.version || "").trim();
const versionCode = Number(meta.nativeVersionCode);

if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) {
  throw new Error(`version.json 的 version 格式无效：${version}`);
}
if (!Number.isInteger(versionCode) || versionCode <= 0) {
  throw new Error(`version.json 的 nativeVersionCode 无效：${meta.nativeVersionCode}`);
}

function writeJson(file, updater) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  updater(data);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
}

writeJson(path.join(root, "package.json"), (pkg) => {
  pkg.version = version;
});

writeJson(path.join(root, "package-lock.json"), (lock) => {
  lock.version = version;
  if (lock.packages && lock.packages[""]) lock.packages[""].version = version;
});

const gradleFile = path.join(root, "android/app/build.gradle");
let gradle = fs.readFileSync(gradleFile, "utf8");
gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
fs.writeFileSync(gradleFile, gradle);

console.log(`Synced version ${version} (nativeVersionCode ${versionCode}) to package.json, package-lock.json and android/app/build.gradle`);