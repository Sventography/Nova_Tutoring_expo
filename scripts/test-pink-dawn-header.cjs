"use strict";
// Pink Dawn header text must stay dark and high-contrast on the bright pink bar.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const themeSource = fs.readFileSync(path.join(root, "app/context/ThemeContext.tsx"), "utf8");
const header = fs.readFileSync(path.join(root, "app/components/HeaderBar.tsx"), "utf8");
const layout = fs.readFileSync(path.join(root, "app/(tabs)/_layout.tsx"), "utf8");

function luminance(hex) {
  const raw = hex.replace("#", "");
  const channels = [0, 2, 4].map((index) => parseInt(raw.slice(index, index + 2), 16) / 255);
  const linear = channels.map((value) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
function contrast(a, b) {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

const pinkBlock = themeSource.split('"theme:pink": withReadability({')[1].split('"theme:dark"')[0];
assert.match(pinkBlock, /name: "Pink Dawn"/);
assert.match(pinkBlock, /isDark: false/);
assert.match(pinkBlock, /titleText: "#1D0A12"/);
assert.match(pinkBlock, /gradient: \[\s*"#FFD1E1"/);

const title = "#1D0A12";
const pinkHeader = "#FFD1E1";
const pinkBg = "#FFF5F8";
assert.ok(contrast(title, pinkHeader) >= 4.5, "Pink Dawn header text needs WCAG AA contrast on the bright pink bar");
assert.ok(contrast(title, pinkBg) >= 4.5, "Pink Dawn title text needs WCAG AA contrast on the page background");
assert.ok(contrast("#FFFFFF", pinkHeader) < 3, "white header text fails on Pink Dawn");
assert.ok(contrast("#e8fbff", pinkHeader) < 3, "the old light header ink fails on Pink Dawn");
assert.ok(contrast("#B01060", "#FFF5F8") >= 4.5, "Pink Dawn accent text stays readable on the page");

assert.match(header, /useTheme\(\)/);
assert.match(header, /const lightHeader = !tokens\.isDark/);
assert.match(header, /tokens\.gradient\[0\]/);
assert.match(header, /tokens\.titleText/);
assert.match(header, /color: headerText/);
assert.doesNotMatch(header, /<Text style=\{S\.name\}/);

assert.match(layout, /tokens\.isDark \? "#06121a" : tokens\.gradient\[0\]/);
assert.match(themeSource, /"theme:default"[\s\S]*isDark: true/);
assert.match(themeSource, /"theme:dark"[\s\S]*isDark: true/);

console.log("PASS: Pink Dawn header uses dark high-contrast text, and white-on-pink stays rejected");
