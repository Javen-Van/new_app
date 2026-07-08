import { access, readFile } from "node:fs/promises";

const requiredFiles = [
  "dist/index.html",
  "dist-electron/electron/main.js",
  "dist-electron/electron/preload.js",
  "README.md",
  "DESIGN.md",
  "Dockerfile",
  "Makefile"
];

for (const file of requiredFiles) {
  await access(file);
}

const packageJson = JSON.parse(await readFile("package.json", "utf8"));
const requiredScripts = ["dev", "build", "start", "typecheck", "smoke"];

for (const script of requiredScripts) {
  if (!packageJson.scripts?.[script]) {
    throw new Error(`Missing package script: ${script}`);
  }
}

console.log("Smoke checks passed.");

