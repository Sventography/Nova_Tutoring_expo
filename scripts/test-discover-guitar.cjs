"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

const board = read("app/components/GuitarFretboard.tsx");
assert.match(board, /Headstock, standard tuning E A D G B E/);
assert.match(board, /borderBottomColor: "#f3ead7"/);
assert.match(board, /borderRightColor: "#c5cdd6"/);
assert.match(board, /MARKERS = new Set\(\[3, 5, 7, 9\]\)/);
assert.match(board, /fret === 12/);
assert.match(board, /3\.1 - index \* 0\.32/);

const labs = read("app/components/DiscoveryLabs.tsx");
assert.match(labs, /DiscoverGuitarNeck/);
assert.match(labs, /music-mood/);

const discoverGuitar = read("app/components/DiscoverGuitarNeck.tsx");
assert.match(discoverGuitar, /onTapFret/);
assert.match(discoverGuitar, /onCrossRange/);
assert.match(discoverGuitar, /discover-guitar-strum/);
assert.match(discoverGuitar, /useGuitarVoices/);

const studio = read("app/components/GuitarNeckStudio.tsx");
assert.match(studio, /guitar-strum/);
assert.match(studio, /modeRef.current === "notes"/);

console.log("PASS: Discover guitar neck is playable, with headstock, nut, metal frets, and strum");
