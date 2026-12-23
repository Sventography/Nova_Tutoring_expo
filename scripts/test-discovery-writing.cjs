// Run with node scripts/test-discovery-writing.cjs
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../app/_lib/discoveryWriting.ts"), "utf8");
const { outputText, diagnostics } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  reportDiagnostics: true,
});
assert.equal(diagnostics.filter((item) => item.category === ts.DiagnosticCategory.Error).length, 0);
const mod = { exports: {} };
new Function("module", "exports", outputText)(mod, mod.exports);
const { writingFeedback } = mod.exports;

const lesson = {
  title: "How do plot and theme differ?",
  activity: "Invent two different plots about patience.",
  insight: "Plot is what happens; theme is an idea explored through events and choices.",
};

const onePlot = writingFeedback(
  "The plot is repairing a bicycle. The theme could be patience between two friends.",
  lesson,
);
assert.match(onePlot.praise, /patience/i);
assert.match(onePlot.suggestion, /second plot/i);
assert.doesNotMatch(`${onePlot.praise} ${onePlot.suggestion}`, /Plot is what happens/);

const twoPlots = writingFeedback(
  "One plot is friends repairing a bicycle while they wait. Another plot is a gardener waiting through a dry week. Both are about patience.",
  lesson,
);
assert.match(twoPlots.praise, /two separate examples/i);
assert.match(twoPlots.praise, /patience/i);
assert.doesNotMatch(twoPlots.suggestion, /second plot/i);

const brief = writingFeedback("too short", lesson);
assert.match(brief.suggestion, /second plot/i);
assert.doesNotMatch(brief.suggestion, /couple of sentences/i);

const shadow = { ...lesson, id: "science-shadow", interest: "science" };
const feedback = (entry) => writingFeedback(entry, shadow);
const growth = feedback("bigger");
assert.match(growth.praise, /grow/);
for (const answer of [
  "Bigger!", "The shadow will get bigger.",
  "The shadow will get bigger. The closer to the light, the bigger the shadow gets.",
  "When the bunny moves closer to the lamp, its shadow grows because it blocks more rays.",
]) {
  assert.deepEqual(feedback(answer), growth);
}
assert.match(feedback("smaller").praise, /shrink/);
assert.match(feedback("The shadow will get smaller.").praise, /shrink/);
assert.match(feedback("same").praise, /steady/);
assert.match(feedback("I’m not sure.").praise, /experiment first/);
for (const answer of [
  "The shadow will not get bigger", "bigger or smaller?", "The bunny will get bigger",
  "The shadow will get bigger as we move toward the wall", "pineapple",
]) {
  assert.notDeepEqual(feedback(answer), growth);
  assert.doesNotMatch(Object.values(feedback(answer)).join(" "), /correct|story|sentences|plot|characters/i);
}
const secret = "The copper kettle whistled before anyone opened the blue door today.";
const local = writingFeedback(secret, { ...lesson, id: "science-waves", interest: "science", hook: "A speaker vibrates." });
assert.doesNotMatch(JSON.stringify(local), /copper kettle|story|plot|people in|word count/i);


console.log("Discovery writing checks passed");
