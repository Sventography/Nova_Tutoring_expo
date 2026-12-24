// Check the actual theme palette, composites, gradients and filled controls.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const React = require("react");
const root = path.resolve(__dirname, "..");
const read = file => fs.readFileSync(path.join(root, file), "utf8");

function load(code, imports = {}) {
  const output = ts.transpileModule(code, { fileName: "fixture.tsx", compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  } }).outputText;
  const module = { exports: {} };
  new Function("exports", "module", "require", output)(module.exports, module, id => {
    if (id === "react" || id === "react/jsx-runtime") return require(id);
    assert.ok(Object.hasOwn(imports, id), "Unexpected import " + id);
    return imports[id];
  });
  return module.exports;
}

const contrast = load(read("features/theme/themeContrast.ts"));
const { parseHex, contrastRatio, onAccentColor, CONTRAST_AA } = contrast;
const { THEMES } = load(read("app/context/ThemeContext.tsx"), {
  "@react-native-async-storage/async-storage": {},
  "./UserContext": {}, "./PurchasesContext": {}, "../../features/theme/themeContrast": contrast,
});
assert.equal(contrastRatio("#000000", "#FFFFFF"), 21);
assert.equal(contrastRatio("#FFFFFF", "#000000"), 21);
assert.equal(contrastRatio("invalid", "#FFFFFF"), 0);
assert.equal(onAccentColor("#777777"), "#000000", "middle gray needs pure black, not fixed navy or white");
assert.equal(onAccentColor("#65EFDA"), "#071018", "the custom lesson mint keeps its readable dark ink");

function hex(channels) { return "#" + channels.map(c => Math.round(c).toString(16).padStart(2, "0")).join(""); }
function composite(foreground, background) {
  if (foreground.startsWith("#")) return foreground;
  const rgba = foreground.match(/^rgba\(([^)]+)\)$/);
  assert.ok(rgba, foreground);
  const [r, g, b, a] = rgba[1].split(",").map(Number);
  return hex([r, g, b].map((channel, i) => channel * a + parseHex(background)[i] * (1 - a)));
}
function gradientSamples([from, to]) {
  const a = parseHex(from), b = parseHex(to);
  return Array.from({ length: 21 }, (_, step) => hex(a.map((channel, i) => channel + (b[i] - channel) * step / 20)));
}
let minimum = Infinity;
function readable(foreground, background, label) {
  const ratio = contrastRatio(foreground, background);
  minimum = Math.min(minimum, ratio);
  assert.ok(ratio >= CONTRAST_AA, `${label}: ${foreground} on ${background} = ${ratio.toFixed(2)}`);
}
for (const t of Object.values(THEMES)) {
  const backgrounds = [t.bg, t.card, ...gradientSamples(t.gradient)];
  for (const background of backgrounds) {
    for (const key of ["text", "titleText", "accent"]) readable(t[key], background, t.name + " " + key);
    readable(t.pillText, composite(t.pillBg, background), t.name + " actual pill");
  }
  readable(t.cardText, t.card, t.name + " secondary text");
  readable(t.onAccent, t.accent, t.name + " filled-button ink");
}

// Render the real reusable button functions, not a fixture copy of their colors.
function functions(file, names, globals = {}) {
  const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = source.statements.filter(n => ts.isFunctionDeclaration(n) && names.includes(n.name?.text));
  assert.equal(declarations.length, names.length);
  const code = declarations.map(n => n.getText(source)).join("\n");
  return load('import { jsx, jsxs } from "react/jsx-runtime";\n' +
    'const React = require("react"); const Pressable = "Pressable", Text = "Text";\n' +
    'const s = {}, styles = {}; const { onAccentColor } = require("contrast");\n' +
    code + "\nmodule.exports = {" + names.join(",") + "};", { contrast, ...globals });
}
const { StepButton } = functions("app/components/DiscoverySteps.tsx", ["lessonAccent", "StepButton"]);
const { ActionButton } = functions("app/(tabs)/discover.tsx", ["ActionButton"]);
const { ModeChip } = functions("app/components/GuitarNeckStudio.tsx", ["ModeChip"]);
const flatten = value => Object.assign({}, ...[value].flat(Infinity).filter(Boolean));
function checkControl(control, label) {
  const style = flatten(typeof control.props.style === "function" ? control.props.style({ pressed: false }) : control.props.style);
  const text = React.Children.toArray(control.props.children).find(child => child.type === "Text");
  assert.ok(text, label);
  readable(flatten(text.props.style).color, style.backgroundColor, label);
}
for (const tokens of Object.values(THEMES)) {
  checkControl(StepButton({ title: "Continue", tokens, primary: true, onPress() {} }), tokens.name + " lesson");
  checkControl(ActionButton({ title: "Continue", tokens, primary: true, onPress() {} }), tokens.name + " Discover");
  checkControl(ModeChip({ label: "Notes", selected: true, testID: "notes", accent: tokens.accent,
    text: tokens.text, border: tokens.border, card: tokens.card, onPress() {} }), tokens.name + " guitar mode");
}

// All less-generic retained controls must use the same token for their actual
// label and spinner; fixed dark stylesheet ink cannot override a light theme.
const counts = {
  "app/(tabs)/ask.tsx": 2, "app/(tabs)/discover.tsx": 2,
  "app/night-studio.tsx": 5, "app/components/GuitarNeckStudio.tsx": 1,
  "app/review.tsx": 1, "app/expeditions.tsx": 4,
  "app/change-username.tsx": 2, "app/change-email.tsx": 2,
  "app/reset-password.tsx": 2, "app/(tabs)/discord.tsx": 1,
};
for (const [file, minimumUses] of Object.entries(counts)) {
  const source = read(file);
  assert.ok(source.split("tokens.onAccent").length - 1 >= minimumUses, file + " controls use computed button ink");
  assert.doesNotMatch(source, /<(?:Text|ActivityIndicator)[^>]*(?:style=\{(?:styles|S)\.primary(?:Btn)?Text\}|color="#001018")/,
    file + " must not render fixed dark ink on a theme accent");
}
console.log(`PASS: all ${Object.keys(THEMES).length} themes, gradient samples, composited pills and real lesson/Discover/guitar controls have at least ${minimum.toFixed(2)}:1 contrast.`);
