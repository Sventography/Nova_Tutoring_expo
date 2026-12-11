const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.join(__dirname, "..");
function load(file, env = {}) {
  const source = fs.readFileSync(path.join(root, file), "utf8");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "process", compiled)(mod, mod.exports, { env });
  return mod.exports;
}
const p = load("features/creativeIsland/progress.ts");
const before = p.freshCreativeProgress();
let after = p.completeCreativeCheckpoint(before, "music");
assert.equal(before.checkpoints.music, false);
assert.equal(after.checkpoints.music, true);
assert.equal(p.completeCreativeCheckpoint(after, "music"), after);
assert.equal(p.completeCreativeCheckpoint(after, "forged-id"), after);
assert.equal(p.nextCreativeCheckpoint(after), "painting");
for (const id of p.SUBJECTS) after = p.completeCreativeCheckpoint(after, id);
assert.equal(p.nextCreativeCheckpoint(after), null);
for (let repeat = 0; repeat < 20; repeat++) for (const id of p.PLACES) after = p.discoverCreativePlace(after, id);
assert.deepEqual(after.discoveries, p.PLACES);
assert.deepEqual(p.freshCreativeProgress(), before);
assert.equal(p.discoverCreativePlace(after, "fake-place"), after);
assert.equal(p.createCreativeStory("Title", "   ", "1"), null);
assert.equal(p.createCreativeStory("Title", "Too short", "1"), null);
const story = p.createCreativeStory(" x ", "A new island grew where there had been empty water.", "1");
assert.equal(story.title, "x");
assert.equal(p.createCreativeStory("a".repeat(100), "b".repeat(9000), "2").body.length, 4000);
let gallery = [];
for (let i = 0; i < 20; i++) gallery = p.keepCreation(gallery, { id: String(i), title: "work " + i });
assert.equal(gallery.length, 8);
gallery = p.keepCreation(gallery, { id: "19", title: "replacement" });
assert.equal(gallery.length, 8);
assert.equal(gallery[0].title, "replacement");
const flagsFile = "features/creativeIsland/flags.ts";
for (const value of [undefined, "", "0", "false", "TRUE", "yes"]) {
  assert.equal(load(flagsFile, { EXPO_PUBLIC_CREATIVE_ISLAND: value }).CREATIVE_ISLAND_ENABLED, false);
}
for (const value of ["1", "true"]) assert.equal(load(flagsFile, { EXPO_PUBLIC_CREATIVE_ISLAND: value }).CREATIVE_ISLAND_ENABLED, true);
assert.equal(load(flagsFile, { EXPO_PUBLIC_ISLAND_WALKING: "1", EXPO_PUBLIC_ISLAND_ORBIT_LAB: "1" }).CREATIVE_ISLAND_ENABLED, false);
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
assert.equal(vercel.git.deploymentEnabled["prototype/island-creative-world"], false);
for (const dir of ["components/creativeIsland", "features/creativeIsland"]) {
  for (const file of fs.readdirSync(path.join(root, dir))) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = fs.readFileSync(path.join(root, dir, file), "utf8");
    assert.equal(/\b(?:fetch\s*\(|supabase|addIslandXp|addXP|addCoins|recordPractice)\b/.test(source), false, dir + "/" + file + " must not write real app progress or network data");
    if (file !== "useCreativeCollection.ts") assert.equal(/\b(?:AsyncStorage|localStorage)\b/.test(source), false, "Persistent access belongs only to the isolated collection adapter: " + file);
  }
}
console.log("Creative Island: isolated flag, idempotent preview checkpoints/discoveries, story limits, collection boundary and deployment guard passed.");
