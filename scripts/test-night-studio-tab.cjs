"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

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
const tab = load("app/_lib/nightStudioTab.ts");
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

const layout = read("app/(tabs)/_layout.tsx");
const bar = read("app/components/ScrollableTabBar.tsx");
const tabScreen = read("app/(tabs)/night-studio.tsx");
const stackScreen = read("app/night-studio.tsx");
const discover = read("app/(tabs)/discover.tsx");

assert.match(layout, /name="night-studio"/);
assert.match(layout, /title: "NIGHT STUDIO"/);
assert.match(layout, /Ionicons name="moon"/);
assert.match(bar, /"night-studio"/);
assert.match(bar, /NIGHT_STUDIO_ROUTE/);
assert.match(bar, /nightStudioTabPalette/);
assert.match(bar, /gold\.active/);
assert.match(bar, /gold\.inactive/);
assert.match(bar, /gold\.highlight/);
assert.match(bar, /nightStudioItem/);
assert.match(tabScreen, /export \{ default \} from "\.\.\/night-studio"/);
assert.match(stackScreen, /Night Studio/);
assert.match(stackScreen, /<StudyStage/);
assert.match(discover, /\["Night Studio", "\/night-studio"\]/);
assert.equal(fs.existsSync(path.join(root, "app/night-studio.tsx")), true);
assert.equal(fs.existsSync(path.join(root, "app/_lib/nightCatalog.ts")), true);
assert.equal(fs.existsSync(path.join(root, "features/nightStudio/progress.ts")), true);

assert.equal(tab.NIGHT_STUDIO_GOLD.darkActive, "#F5C451");
assert.equal(tab.NIGHT_STUDIO_GOLD.darkInactive, "#E5B84B");
assert.equal(tab.NIGHT_STUDIO_GOLD.lightActive, "#8A5E00");
assert.equal(tab.NIGHT_STUDIO_GOLD.lightInactive, "#9A6B00");

for (const tokens of Object.values(theme.THEMES)) {
  const palette = tab.nightStudioTabPalette(tokens.isDark, tokens.card);
  const barBg = tab.tabBarBackground(tokens.isDark, tokens.card);
  assert.equal(palette.bar, barBg, tokens.name + " tab bar");
  for (const color of [palette.active, palette.inactive]) {
    const ratio = contrast.contrastRatio(color, barBg);
    assert.ok(
      ratio >= contrast.CONTRAST_AA,
      `${tokens.name}: Night Studio gold ${color} on tab bar ${barBg} is ${ratio.toFixed(2)}`,
    );
  }
  const standard = tab.standardTabColors(tokens.isDark, tokens.titleText, tokens.text);
  if (!tokens.isDark) {
    const activeRatio = contrast.contrastRatio(standard.active, barBg);
    assert.ok(
      activeRatio >= contrast.CONTRAST_AA,
      `${tokens.name}: standard tab ${standard.active} on ${barBg} is ${activeRatio.toFixed(2)}`,
    );
  }
}

console.log("PASS: Golden Night Studio tab is registered with distinct AA gold styling");
