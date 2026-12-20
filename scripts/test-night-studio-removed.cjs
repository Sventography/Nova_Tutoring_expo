"use strict";
// Night Studio is gone from the client. Discover guitar/lighting and saved journal notes stay.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const exists = (relative) => fs.existsSync(path.join(root, relative));

for (const gone of [
  "app/night-studio.tsx",
  "app/_lib/nightCatalog.ts",
  "app/_lib/nightStory.ts",
  "features/nightStudio/progress.ts",
]) {
  assert.equal(exists(gone), false, gone + " should be removed");
}

assert.equal(exists("app/guitar-neck.tsx"), true);
assert.equal(exists("app/components/GuitarFretboard.tsx"), true);
assert.equal(exists("app/components/GuitarNeckStudio.tsx"), true);
assert.equal(exists("app/_lib/guitarNeck.ts"), true);
assert.equal(exists("app/_lib/guitarTone.ts"), true);
assert.equal(exists("features/lightingLab/LightingLab.tsx"), true);
assert.equal(exists("features/discover/teal-guitar.jpg"), true);
assert.equal(exists("features/nightStudio/studioKey.ts"), true);

const discover = read("app/(tabs)/discover.tsx");
assert.equal(discover.includes("Night Studio"), false);
assert.equal(discover.includes("/night-studio"), false);
assert.match(discover, /\["My Journal", "\/journal"\]/);
assert.match(discover, /DiscoveryLabs/);

const journal = read("app/(tabs)/journal.tsx");
assert.equal(journal.includes("studioNote"), false);
assert.equal(journal.includes("onlyNote"), false);
assert.match(journal, /matchingNotes\(notes, query\)/);

const guitar = read("app/guitar-neck.tsx");
assert.match(guitar, /GuitarNeckStudio/);
assert.equal(guitar.includes("night-studio"), false);

console.log("PASS: Night Studio client entry points are gone; Discover guitar, lighting, and journal listing remain");
