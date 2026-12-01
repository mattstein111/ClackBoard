// One version for the whole repo. `node tools/version.mjs` prints it, or fails if the files disagree;
// `node tools/version.mjs set 0.3.0` writes it everywhere. The release workflow tags v<version>.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const FILES = [
  ["package.json", /("version":\s*")([^"]+)(")/],
  ["custom_components/clackboard/manifest.json", /("version":\s*")([^"]+)(")/],
  ["tizen/config.xml", /(<widget[^>]*\sversion=")([^"]+)(")/],
  ["android/app/build.gradle.kts", /(versionName = ")([^"]+)(")/],
  ["tvos/ClackBoard/Info.plist", /(<key>CFBundleShortVersionString<\/key>\s*<string>)([^<]+)(<)/],
];

const [cmd, next] = process.argv.slice(2);
if (cmd === "set") {
  if (!/^\d+\.\d+\.\d+$/.test(next ?? "")) throw new Error("usage: node tools/version.mjs set X.Y.Z");
  for (const [file, re] of FILES) writeFileSync(file, readFileSync(file, "utf8").replace(re, `$1${next}$3`));
  execSync("npm install --package-lock-only --ignore-scripts --silent", { stdio: "inherit" });
}
const found = FILES.map(([file, re]) => [file, readFileSync(file, "utf8").match(re)?.[2]]);
const versions = new Set(found.map(([, v]) => v));
if (versions.size !== 1 || versions.has(undefined)) {
  for (const [file, v] of found) console.error(`${v ?? "missing"}\t${file}`);
  process.exit(1);
}
console.log([...versions][0]);
