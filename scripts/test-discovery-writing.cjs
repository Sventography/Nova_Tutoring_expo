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
assert.match(brief.suggestion, /couple of sentences/i);

console.log("Discovery writing checks passed");
