"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
function load(file) {
  const out = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  new Function("exports", "require", code)(out, name => name === "expo-router" ? { Redirect: "redirect" } : require(name));
  return out;
}
const home = load("app/(tabs)/home.tsx").default();
assert.equal(home.type, "redirect");
assert.equal(home.props.href, "/(tabs)/island");
const visits = load("app/_lib/habitatVisit.ts").LEGENDARY_VISITS;
assert.equal(visits.axolotlOracle.href, home.props.href);
assert.equal(visits.celestra.href, home.props.href);
for (const visit of Object.values(visits)) assert.notEqual(visit.href, "/(tabs)/home");
const tabs = fs.readFileSync(path.join(root, "app/(tabs)/_layout.tsx"), "utf8");
assert.match(tabs, /<Tabs.Screen name="home" options=\{\{ href: null \}\} \/>/);
console.log("PASS: saved Home links and habitat visits reach Island without adding a Home tab.");
