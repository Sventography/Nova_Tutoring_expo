const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const source = fs.readFileSync(require.resolve('../components/island3d/islandFrameLoop.ts'), 'utf8');
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject });

function run(fps, refresh, stall = false) {
  let next = 0, now = 0, callback;
  const paints = [], cancelled = [];
  const stop = exportsObject.startIslandFrameLoop(() => paints.push(now), fps,
    cb => { callback = cb; return ++next; }, id => cancelled.push(id));
  for (let i = 0; i < refresh * 10; i++) {
    now = i * 1000 / refresh + (i % 3 - 1) * 0.12;
    // Simulate a suspended JS thread: no catch-up burst should be scheduled.
    if (stall && now > 4000 && now < 6000) continue;
    callback(now);
  }
  stop();
  const count = paints.length;
  callback(now + 10000); // An already queued callback must not resurrect the loop.
  assert.equal(paints.length, count);
  assert.equal(cancelled.length, 1);
  return paints;
}

for (const refresh of [60, 90, 120]) {
  const frames = run(30, refresh);
  assert.ok(Math.abs(frames.length - 300) <= 1, `${refresh} Hz: ${frames.length} paints`);
  const gaps = frames.slice(1).map((t, i) => t - frames[i]);
  assert.ok(Math.max(...gaps) < 1000 / 30 + 1000 / refresh + 0.5);
}
assert.ok(Math.abs(run(60, 60).length - 600) <= 1);
assert.ok(Math.abs(run(30, 60, true).length - 240) <= 2);
console.log('PASS: 30 FPS cadence at 60/90/120 Hz, web 60 FPS, stall recovery and cancellation');
