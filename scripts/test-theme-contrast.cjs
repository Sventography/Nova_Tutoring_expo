"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");

function load(relative, imports = {}) {
  const filename = path.join(root, relative);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
  }).outputText;
  const exports = {};
  new Function("exports", "require", output)(exports, (name) => {
    if (Object.hasOwn(imports, name)) return imports[name];
    throw new Error("unexpected import " + name + " from " + relative);
  });
  return exports;
}

const contrast = load("app/_lib/themeContrast.ts");
const theme = load("app/context/ThemeContext.tsx", {
  react: {
    createContext: () => ({ Provider: "Provider" }),
    useCallback: (fn) => fn,
    useContext: () => null,
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
    useState: (value) => [value, () => {}],
  },
  "@react-native-async-storage/async-storage": { default: { getItem: async () => null, setItem: async () => {} } },
  "./UserContext": { useUser: () => ({ supabaseUserId: null }) },
  "./PurchasesContext": { usePurchases: () => ({ purchases: {}, purchasesReady: true }) },
});

assert.ok(contrast.contrastRatio("#1D0A12", "#FFD1E1") >= 4.5);
assert.ok(contrast.contrastRatio("#FFFFFF", "#FFD1E1") < 3);

const pairs = [
  ["text", "bg"],
  ["text", "card"],
  ["cardText", "card"],
  ["titleText", "bg"],
  ["titleText", "gradient0"],
  ["text", "gradient0"],
  ["pillText", "card"],
  ["accent", "bg"],
  ["accent", "card"],
];

for (const tokens of Object.values(theme.THEMES)) {
  for (const [fgKey, bgKey] of pairs) {
    const foreground = tokens[fgKey];
    const background = bgKey === "gradient0" ? tokens.gradient[0] : tokens[bgKey];
    const ratio = contrast.contrastRatio(foreground, background);
    assert.ok(
      ratio >= contrast.CONTRAST_AA,
      `${tokens.name}: ${fgKey} ${foreground} on ${bgKey} ${background} is ${ratio.toFixed(2)}`
    );
  }
}

const header = fs.readFileSync(path.join(root, "app/components/HeaderBar.tsx"), "utf8");
assert.match(header, /tokens\.titleText/);
assert.match(header, /lightHeader \? tokens\.gradient\[0\]/);

console.log("PASS: every theme keeps AA contrast for text, titles, pills, and accents");
