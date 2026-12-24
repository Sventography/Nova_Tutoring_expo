"use strict";
// Portrait fallbacks for My Companions, the friendship modal, and the dock figure.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

const presence = read("app/components/CompanionPresence.tsx");
assert.match(presence, /stageFailed \? null/);
assert.match(presence, /catalogSource/);
assert.match(presence, /onError=\{\(\) => \{/);
assert.match(presence, /fallbackLabel/);
assert.doesNotMatch(presence, /if \(!source\) return null/);
assert.match(presence, /styles\.fallback/);

const layout = read("app/(tabs)/_layout.tsx");
assert.match(layout, /portraitFailed/);
assert.match(layout, /onError=\{\(\) => setPortraitFailed\(true\)\}/);
assert.match(layout, /friendshipPortraitFallback/);
assert.match(layout, /fallbackLabel=\{/);
assert.match(layout, /legendaryEntrance\.stopAnimation\(\)/);

const shop = read("app/(tabs)/shop.tsx");
assert.match(shop, /function CompanionPortrait/);
assert.match(shop, /onError=\{\(\) => setFailed\(true\)\}/);
assert.match(shop, /<CompanionPortrait/);
assert.match(shop, /setThemeById\("theme:default" as any\)/);
assert.doesNotMatch(shop, /setThemeById\("theme:dark" as any\)/);

const theme = read("app/context/ThemeContext.tsx");
assert.match(theme, /theme_pink: "theme:pink"/);
assert.match(theme, /"theme:pink-dawn": "theme:pink"/);
assert.match(theme, /rawSku\.startsWith\("theme_"\)/);

const overlay = read("app/components/ThemeOverlay.tsx");
assert.match(overlay, /theme:pink:dawn/);

console.log("PASS: companion portraits, friendship modal, and Pink Dawn aliases keep a visible fallback");
