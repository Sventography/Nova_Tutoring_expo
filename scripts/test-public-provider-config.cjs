const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const { getConfig } = require("@expo/config");

const project = path.resolve(__dirname, "..");
const marker = "synthetic-provider-key-must-stay-server-side";
process.env.EXPO_NO_DOTENV = "1";
process.env.EXPO_PUBLIC_OPENAI_API_KEY = marker;
process.env.EXPO_PUBLIC_OPENAI_KEY = marker;
const { exp } = getConfig(project, { isPublicConfig: true });
assert.ok(!JSON.stringify(exp).includes(marker), "Provider key entered the public Expo configuration");

// Expo also substitutes public env references directly into client modules.
function checkClientDirectory(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) checkClientDirectory(file);
    if (!entry.isFile() || !/\.[jt]sx?$/.test(entry.name)) continue;
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /EXPO_PUBLIC_OPENAI_(?:API_)?KEY|api\.openai\.com\//, file);
  }
}
for (const directory of ["app", "components", "lib", "src"]) {
  checkClientDirectory(path.join(project, directory));
}
console.log("PASS public Expo configuration and client modules exclude provider credentials and direct OpenAI calls");
