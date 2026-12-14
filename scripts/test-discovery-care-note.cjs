// Run with node scripts/test-discovery-care-note.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const source = fs.readFileSync(path.join(root, "app/_lib/discoveryCareNote.ts"), "utf8");
const { outputText, diagnostics } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
});
assert.equal(diagnostics.filter((item) => item.category === ts.DiagnosticCategory.Error).length, 0);
const mod = { exports: {} };
new Function("module", "exports", outputText)(mod, mod.exports);
const { initialCareState, applyCareResult, draftSaysOkay } = mod.exports;

const note = "If you want to talk, or you feel like you might be in danger, you can tell me. In the US, you can call or text 988.";
const shown = applyCareResult(initialCareState(), { careNote: note, signal: "self-harm", score: 0.8 }, false);
assert.equal(shown.note, note);
assert.equal(shown.shown, true);

const again = applyCareResult(shown, { careNote: "", signal: "", score: 0 }, false);
assert.equal(again.note, note, "a second Nova's take with no care note keeps the note");
assert.equal(again.signal, "self-harm");

const failed = applyCareResult(shown, { careNote: "", signal: "", score: 0 }, false);
assert.equal(failed.note, note, "a failed or empty response keeps the note");

const away = shown;
const returned = applyCareResult(away, { careNote: "", signal: "", score: 0 }, false);
assert.equal(returned.note, note, "leaving the step and coming back keeps the note");

const stronger = "If you want to talk, or you feel like you might be in danger, you can tell me. In the US, you can call or text 988.";
const replaced = applyCareResult(shown, { careNote: stronger, signal: "self-harm/intent", score: 0.95 }, false);
assert.equal(replaced.note, stronger);
assert.equal(replaced.signal, "self-harm/intent");
assert.equal(replaced.score, 0.95);
assert.equal(replaced.acknowledged, false);

for (const entry of ["I'm okay", "I'm fine", "no I'm good", "I am alright"]) {
  assert.equal(draftSaysOkay(entry), true, entry);
  const cleared = applyCareResult(shown, { careNote: "", signal: "", score: 0 }, true);
  assert.equal(cleared.note, "", entry);
  assert.equal(cleared.acknowledged, true);
}
assert.equal(draftSaysOkay("The theme is patience and I'm okay with the ending."), false);

const steps = fs.readFileSync(path.join(root, "app/components/DiscoverySteps.tsx"), "utf8");
const writingAt = steps.indexOf("function WritingStep");
assert.ok(writingAt > 0);
const parent = steps.slice(0, writingAt);
const child = steps.slice(writingAt);
assert.match(parent, /const \[care, setCare\] = useState<CareState>\(initialCareState\)/);
assert.match(parent, /care=\{care\}/);
assert.match(parent, /onCare=\{setCare\}/);
assert.doesNotMatch(child, /const \[careNote,/);
assert.doesNotMatch(child, /setCareNote\(/);
const back = parent.slice(parent.indexOf('title="Back"'), parent.indexOf('title="Back"') + 180);
assert.match(back, /setStep/);
assert.doesNotMatch(back, /setCare/);
