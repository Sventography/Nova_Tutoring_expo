"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function load(relative, imports = {}) {
  const filename = path.join(root, relative);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
    reportDiagnostics: true,
  });
  const errors = (output.diagnostics || []).filter((item) => item.category === ts.DiagnosticCategory.Error);
  assert.equal(errors.length, 0, relative + " " + errors.map((item) => item.messageText).join("; "));
  const exports = {};
  new Function("exports", "require", output.outputText)(exports, (name) => {
    if (Object.hasOwn(imports, name)) return imports[name];
    if (name.startsWith(".")) {
      const resolved = path.resolve(path.dirname(filename), name.endsWith(".ts") || name.endsWith(".tsx") ? name : name + ".ts");
      return load(path.relative(root, resolved), imports);
    }
    throw new Error("unexpected import " + name + " from " + relative);
  });
  return exports;
}

const coding = load("features/nightStudio/studios/codingScience/codingLabEngine.ts");
const astro = load("features/nightStudio/studios/codingScience/astronomyEngine.ts");
const anatomy = load("features/nightStudio/studios/codingScience/anatomyEngine.ts");
const tokens = load("features/nightStudio/studios/codingScience/tokens.ts");

assert.deepEqual(coding.CODING_LANGUAGES, [
  "python", "javascript", "typescript", "html", "css", "ruby", "cpp", "swift", "sql",
]);

for (const language of coding.CODING_LANGUAGES) {
  const result = coding.runCode(language, coding.starterProgram(language));
  assert.equal(result.ok, true, language + " starter should run: " + (result.error && result.error.message));
  assert.ok(result.output.length > 0, language + " starter should print");
}

assert.equal(coding.runCode("python", 'print("Nova")\nprint(2 + 3)').output, "Nova\n5");
assert.equal(coding.runCode("javascript", 'console.log("Nova");\nconsole.log(2 + 3);').output, "Nova\n5");
assert.equal(coding.runCode("typescript", 'const n: number = 4;\nconsole.log(n * 2);').output, "8");
assert.equal(coding.runCode("ruby", 'puts "Kepler"').output, "Kepler");
assert.equal(coding.runCode("swift", 'print(7 + 5)').output, "12");
assert.match(coding.runCode("cpp", coding.starterProgram("cpp")).output, /Night Studio/);
assert.match(coding.runCode("html", "<h1>Astronomy</h1>\n<p>Look up.</p>").output, /Heading 1: Astronomy/);
assert.match(coding.runCode("css", "h1 {\n  color: gold;\n}").output, /color: gold/);
assert.equal(
  coding.runCode("sql", "SELECT name FROM moons WHERE planet = 'Jupiter' ORDER BY name;").output,
  "name\nEuropa\nGanymede\nIo",
);

const banned = coding.runCode("javascript", 'eval("1 + 1")');
assert.equal(banned.ok, false);
assert.match(banned.error.message, /eval/);

const pyPass = coding.evaluateCodingChallenge("py-print", 'print("Nova")');
assert.equal(pyPass.passed, true);
assert.equal(pyPass.pointsAwarded, 12);
assert.equal(pyPass.streak, 1);

const pyFail = coding.evaluateCodingChallenge("py-print", 'print("Night")');
assert.equal(pyFail.passed, false);
assert.deepEqual(pyFail.highlightLines, [1]);
assert.match(pyFail.explanation, /console printed|wants/i);

const colon = coding.evaluateCodingChallenge("py-bug-colon", "for i in range(2)\n    print(i)");
assert.equal(colon.passed, false);
assert.equal(colon.highlightLines[0], 1);
assert.match(colon.explanation, /colon/i);
assert.equal(coding.evaluateCodingChallenge("py-bug-colon", "for i in range(2):\n    print(i)").passed, true);

const jsBug = coding.evaluateCodingChallenge("js-bug-off-by-one", "for (i = 1; i < 3; i = i + 1) {\n  console.log(i);\n}");
assert.equal(jsBug.passed, false);
assert.equal(jsBug.highlightLines[0], 1);
assert.match(jsBug.explanation, /i < 3|line 1/i);
assert.equal(coding.evaluateCodingChallenge("js-bug-off-by-one", "for (i = 1; i <= 3; i = i + 1) {\n  console.log(i);\n}").passed, true);

const htmlBug = coding.evaluateCodingChallenge("html-bug-close", "<h1>Lab</h1>\n<p>Stay curious.");
assert.equal(htmlBug.passed, false);
assert.equal(htmlBug.highlightLines[0], 2);

const cssBug = coding.evaluateCodingChallenge("css-bug-colon", "p {\n  color ivory;\n}");
assert.equal(cssBug.passed, false);
assert.equal(cssBug.highlightLines[0], 2);

let score = coding.emptyScore();
score = coding.applyScore(score, pyPass, "py-print");
assert.equal(score.points, 12);
assert.equal(score.streak, 1);
const again = coding.evaluateCodingChallenge("py-print", 'print("Nova")', score);
assert.equal(again.pointsAwarded, 0);
score = coding.applyScore(score, coding.evaluateCodingChallenge("py-math", "print(7 + 5)", score), "py-math");
assert.equal(score.streak, 2);
assert.ok(score.points > 12);

assert.equal(astro.keplerPeriodYears(1), 1);
assert.equal(astro.keplerPeriodYears(4), 8);
const kepler = astro.keplerCheck(4);
assert.equal(kepler.matches, true);
assert.ok(Math.abs(kepler.tSquared - 64) < 1e-10);
assert.throws(() => astro.keplerPeriodYears(0));

assert.equal(astro.lunarIllumination(0), 0);
assert.ok(Math.abs(astro.lunarIllumination(astro.SYNODIC_MONTH_DAYS / 4) - 0.5) < 1e-10);
assert.ok(Math.abs(astro.lunarIllumination(astro.SYNODIC_MONTH_DAYS / 2) - 1) < 1e-10);
assert.equal(astro.lunarPhase(0).illuminationPercent, 0);
assert.equal(astro.lunarPhase(astro.SYNODIC_MONTH_DAYS / 4).illuminationPercent, 50);
assert.equal(astro.lunarPhase(astro.SYNODIC_MONTH_DAYS / 2).illuminationPercent, 100);
assert.equal(astro.lunarPhase(0).name, "New Moon");
assert.equal(astro.lunarPhase(astro.SYNODIC_MONTH_DAYS / 2).name, "Full Moon");

const orion = astro.lookupConstellation("Orion");
assert.equal(orion.id, "orion");
assert.ok(orion.stars.some((star) => star.name === "Betelgeuse"));
assert.equal(astro.lookupConstellation("southern-cross").name, "Southern Cross");
assert.equal(astro.lookupConstellation("nope"), null);
assert.ok(astro.CONSTELLATIONS.length >= 7);
assert.ok(astro.constellationsForSeason("winter").every((item) => item.season === "winter"));
assert.equal(astro.constellationsForSeason("winter").some((item) => item.id === "orion"), true);
assert.equal(astro.eclipseState(0, 0).solarEclipse, true);
assert.equal(astro.eclipseState(astro.SYNODIC_MONTH_DAYS / 2, 0).lunarEclipse, true);
assert.equal(astro.gradeAstronomyQuiz("kepler", 1).correct, true);
assert.equal(astro.gradeAstronomyQuiz("kepler", 0).xp, 0);

const skeletal = anatomy.structuresForLayer("skeletal");
assert.ok(skeletal.length >= 4);
assert.ok(skeletal.every((item) => item.layer === "skeletal"));
assert.equal(anatomy.structuresForLayer("digestive").some((item) => item.id === "liver"), true);
assert.equal(anatomy.lookupOrganelle("Mitochondria").id, "mitochondria");
assert.equal(anatomy.lookupOrganelle("nucleus").name, "Nucleus");
assert.equal(anatomy.lookupOrganelle("nope"), null);
const diag = anatomy.scoreDiagnostic("fatigue-lactate", 1, 3);
assert.equal(diag.correct, true);
assert.ok(diag.points >= 14);
assert.equal(anatomy.scoreDiagnostic("fatigue-lactate", 0, 1).correct, false);
let leitner = anatomy.emptyLeitner();
const recall = anatomy.gradeRecall(leitner, "mito", "Mitochondrion");
assert.equal(recall.correct, true);
assert.equal(recall.state.box.mito, 2);

for (const pair of tokens.assertNightStudioContrast()) {
  assert.ok(pair.passes, pair.name + " is " + pair.ratio.toFixed(2));
  assert.ok(pair.ratio >= 4.5, pair.name);
}
assert.equal(tokens.NIGHT_STUDIO_TOKENS.obsidian, "#09090B");
assert.equal(tokens.NIGHT_STUDIO_TOKENS.gold, "#D4AF37");
assert.equal(tokens.NIGHT_STUDIO_TOKENS.ivory, "#F8F7F4");

const studioDir = path.join(root, "features/nightStudio/studios/codingScience");
for (const file of [
  "index.ts",
  "CodingLabStudio.tsx",
  "codingLabEngine.ts",
  "AstronomyStudio.tsx",
  "astronomyEngine.ts",
  "AnatomyBiologyStudio.tsx",
  "anatomyEngine.ts",
]) {
  assert.equal(fs.existsSync(path.join(studioDir, file)), true, file);
}

const index = fs.readFileSync(path.join(studioDir, "index.ts"), "utf8");
assert.match(index, /CODING_SCIENCE_STUDIO_MODULES/);
assert.match(index, /NightStudioCodingScienceHub/);
assert.match(index, /lazy\(/);
assert.match(index, /CodingScienceSkeleton/);

const codingUi = fs.readFileSync(path.join(studioDir, "CodingLabStudio.tsx"), "utf8");
assert.match(codingUi, /LessonFlowShell/);
assert.match(codingUi, /"Run"/);
assert.match(codingUi, /Check my answer/);
assert.match(codingUi, /Coding Coach/);
assert.match(codingUi, /Color preview/);
assert.match(codingUi, /Show hint/);
assert.match(codingUi, /Reset starter/);
assert.doesNotMatch(codingUi, /AI Pair-Programming Coach/);
assert.doesNotMatch(codingUi, /\beval\(|new Function/);

const engineSrc = fs.readFileSync(path.join(studioDir, "codingLabEngine.ts"), "utf8");
assert.doesNotMatch(engineSrc, /\beval\(/);
assert.doesNotMatch(engineSrc, /new Function/);

const astroUi = fs.readFileSync(path.join(studioDir, "AstronomyStudio.tsx"), "utf8");
assert.match(astroUi, /LessonFlowShell/);
assert.match(astroUi, /Constellations/);
assert.match(astroUi, /Try a made-up orbit/);
assert.match(astroUi, /Moon's orbit tilt/);
assert.match(astroUi, /solvedQuizzes/);
assert.doesNotMatch(astroUi, /kg-force/);

const anatomyUi = fs.readFileSync(path.join(studioDir, "AnatomyBiologyStudio.tsx"), "utf8");
assert.match(anatomyUi, /LessonFlowShell/);
assert.match(anatomyUi, /Mystery Cases/);
assert.match(anatomyUi, /Biology Coach/);
assert.match(anatomyUi, /Memory Quiz/);
assert.match(anatomyUi, /solvedCases/);
assert.doesNotMatch(anatomyUi, /AI Biology Coach/);

const hubUi = fs.readFileSync(path.join(studioDir, "NightStudioCodingScienceHub.tsx"), "utf8");
assert.match(hubUi, /Coding & Science/);
assert.match(hubUi, /subscriptionTier=\{subscriptionTier\}/);
assert.match(hubUi, /hideBack=\{hideStudioBack\}/);

const fewHints = anatomy.scoreDiagnostic("fatigue-lactate", 1, 0);
const manyHints = anatomy.scoreDiagnostic("fatigue-lactate", 1, 3);
assert.ok(fewHints.points > manyHints.points);
assert.equal(anatomy.recallAnswersMatch("mitochondria", "Mitochondrion"), true);
assert.equal(anatomy.recallAnswersMatch("the mitochondrion", "Mitochondrion"), true);

let drafts = coding.emptyLanguageDrafts();
drafts = coding.rememberLanguageDraft(drafts, "python", 'print("keep")');
assert.equal(coding.languageDraftOrStarter(drafts, "python"), 'print("keep")');
assert.equal(astro.gravityPlainReadout("earth").includes("kg-force"), false);
assert.equal(astro.eclipseState(0, 0).solarEclipse, true);

const tabSafe = [
  "app/(tabs)/_layout.tsx",
  "app/components/ScrollableTabBar.tsx",
];
for (const file of tabSafe) {
  const text = fs.readFileSync(path.join(root, file), "utf8");
  assert.doesNotMatch(text, /codingScience|NightStudioCodingScienceHub|CODING_SCIENCE_STUDIO_MODULES/);
}

const nightStudio = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");
const stage = fs.readFileSync(path.join(root, "features/nightStudio/FlagshipStudioStage.tsx"), "utf8");
assert.match(nightStudio, /FlagshipStudioStage/);
assert.match(stage, /lazy\(\(\) => import\("\.\/studios\/codingScience\/NightStudioCodingScienceHub"\)\)/);
assert.match(stage, /studioId=\{studio\.id\}/);
assert.doesNotMatch(nightStudio, /from ["'].*NightStudioCodingScienceHub["']/);

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const allowed = new Set([...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {}), "react", "react-native"]);
for (const file of fs.readdirSync(studioDir)) {
  if (file.endsWith(".test.ts") || file.endsWith(".test.tsx")) continue;
  const full = path.join(studioDir, file);
  if (!fs.statSync(full).isFile()) continue;
  const text = fs.readFileSync(full, "utf8");
  const imports = [...text.matchAll(/from ["']([^"']+)["']/g)].map((match) => match[1]);
  for (const spec of imports) {
    if (spec.startsWith(".")) continue;
    const pkgName = spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0];
    assert.ok(allowed.has(pkgName), file + " imports uninstalled package " + spec);
  }
  assert.doesNotMatch(text, /require\(["'][^"']+["']\)/);
}

console.log("PASS: Night Studio Wave 3 coding lab, astronomy, anatomy, and WCAG AA tokens");
