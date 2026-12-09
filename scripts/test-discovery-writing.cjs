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

const lesson = { insight: "Side light makes texture visible. A front light flattens it." };
assert.match(writingFeedback("too short", lesson), /another sentence/i);
const reply = writingFeedback("The lamp beside the face made one cheek brighter. I would move it.", lesson);
assert.match(reply, /The lamp beside the face made one cheek brighter/);
assert.match(reply, /Side light makes texture visible/);
assert.equal(writingFeedback("   \n  hi  ", lesson).includes("another sentence"), true);

console.log("Discovery writing checks passed");
