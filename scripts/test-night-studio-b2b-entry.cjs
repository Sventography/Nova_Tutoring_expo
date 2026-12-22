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
    reportDiagnostics: true,
  });
  assert.equal(
    (output.diagnostics || []).length,
    0,
    relative + " " + (output.diagnostics || []).map((item) => item.messageText).join("; "),
  );
  const exports = {};
  new Function("exports", "require", "process", output.outputText)(exports, (name) => {
    if (Object.hasOwn(imports, name)) return imports[name];
    throw new Error("unexpected import " + name + " from " + relative);
  }, { env: {} });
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

const constants = load("app/constants/nightStudioB2B.ts", {
  "expo-constants": { default: { expoConfig: { extra: {} } } },
});

const linkingCalls = [];
const entry = load("features/nightStudio/b2bEntry.ts", {
  "react-native": {
    Platform: { OS: "web" },
    Linking: {
      canOpenURL: async (url) => {
        linkingCalls.push(["canOpenURL", url]);
        return true;
      },
      openURL: async (url) => {
        linkingCalls.push(["openURL", url]);
      },
    },
  },
  "../commerce/storeKit": {
    getStoreKit: () => ({
      getStorefront: async () => "USA",
    }),
  },
  "../../app/constants/nightStudioB2B": constants,
});

const screen = read("app/night-studio.tsx");
const tabScreen = read("app/(tabs)/night-studio.tsx");
const banner = read("features/nightStudio/NightStudioB2BBanner.tsx");
const helpers = read("features/nightStudio/b2bEntry.ts");
const config = read("app/constants/nightStudioB2B.ts");
const appJson = JSON.parse(read("app.json"));
const appConfig = read("app.config.js");

assert.equal(constants.DEFAULT_NIGHT_STUDIO_B2B_URL, "https://nova-tutoring-expo-3.vercel.app/night-studio/institutional");
assert.equal(constants.NIGHT_STUDIO_B2B_URL, constants.DEFAULT_NIGHT_STUDIO_B2B_URL);
assert.equal(constants.NIGHT_STUDIO_B2B_ENTRY_ENABLED, true);
assert.match(config, /EXPO_PUBLIC_NIGHT_STUDIO_B2B_URL/);
assert.match(config, /EXPO_PUBLIC_NIGHT_STUDIO_B2B_ENTRY_ENABLED/);

assert.equal(entry.isHttpsUrl(constants.DEFAULT_NIGHT_STUDIO_B2B_URL), true);
assert.equal(entry.isHttpsUrl("http://nova-tutoring-expo-3.vercel.app/night-studio/institutional"), false);
assert.equal(entry.isHttpsUrl("javascript:alert(1)"), false);
assert.equal(entry.isHttpsUrl("https://user:pass@example.com/night-studio/institutional"), false);
assert.equal(entry.bannerIsConfigured(true, constants.DEFAULT_NIGHT_STUDIO_B2B_URL), true);
assert.equal(entry.bannerIsConfigured(false, constants.DEFAULT_NIGHT_STUDIO_B2B_URL), false);
assert.equal(entry.bannerIsConfigured(true, "http://example.com"), false);

assert.equal(entry.B2B_COPY.default.title, "Schools, Studios & Teams (10+ Seats)?");
assert.equal(entry.B2B_COPY.default.link, "View Bulk Licensing & Institutional Pricing →");
assert.equal(entry.B2B_COPY.inquiry.title, "Schools, Studios & Teams (10+ Seats)?");
assert.equal(entry.B2B_COPY.inquiry.link, "Institutional & School Licensing Inquiry / Bulk Quotes →");
assert.match(entry.B2B_COPY.default.accessibilityLabel, /Opens in your browser/);
assert.match(entry.B2B_COPY.inquiry.accessibilityLabel, /institutional and school licensing inquiry and bulk quotes/);

assert.equal(entry.variantForStorefront("web", null), "default");
assert.equal(entry.variantForStorefront("android", "KR"), "default");
assert.equal(entry.variantForStorefront("ios", "USA"), "default");
assert.equal(entry.variantForStorefront("ios", "US"), "default");
assert.equal(entry.variantForStorefront("ios", "GBR"), "inquiry");
assert.equal(entry.variantForStorefront("ios", ""), "inquiry");
assert.equal(entry.variantForStorefront("ios", null), "inquiry");
assert.equal(entry.isUsStorefront("usa"), true);
assert.equal(entry.isUsStorefront("CAN"), false);

const homeUrl = entry.buildB2BUrl(constants.DEFAULT_NIGHT_STUDIO_B2B_URL, "night-studio-home");
const paywallUrl = entry.buildB2BUrl(constants.DEFAULT_NIGHT_STUDIO_B2B_URL, "night-studio-paywall");
assert.equal(homeUrl, "https://nova-tutoring-expo-3.vercel.app/night-studio/institutional?src=night-studio-home");
assert.equal(paywallUrl, "https://nova-tutoring-expo-3.vercel.app/night-studio/institutional?src=night-studio-paywall");
assert.doesNotMatch(homeUrl, /user|email|token|account/i);
assert.equal(new URL(homeUrl).searchParams.has("uid"), false);

assert.match(entry.b2bFallbackMessage(homeUrl), /Couldn't open the page/);
assert.match(entry.b2bFallbackMessage(homeUrl), /contact\.novatutoring@gmail\.com/);
assert.match(entry.b2bFallbackMessage(homeUrl), /night-studio\/institutional/);

const rewardIndex = screen.indexOf("{owner && save && save.done.map(reward)}");
const bannerIndex = screen.indexOf("<NightStudioB2BBanner");
const scrollClose = screen.indexOf("</ScrollView>");
assert.ok(rewardIndex >= 0, "reward cards remain on the Night Studio home scroll");
assert.ok(bannerIndex > rewardIndex, "B2B banner sits after the reward cards");
assert.ok(scrollClose > bannerIndex, "B2B banner stays inside the home ScrollView");
assert.match(screen, /NightStudioB2BBanner/);
assert.match(screen, /current === null/);
assert.doesNotMatch(screen.slice(screen.indexOf("<StudyStage")), /NightStudioB2BBanner/);
assert.match(tabScreen, /export \{ default \} from "\.\.\/night-studio"/);

assert.match(banner, /accessibilityRole="link"/);
assert.match(banner, /testID="night-studio-b2b-entry"/);
assert.match(banner, /minHeight: 56/);
assert.match(banner, /NIGHT_STUDIO_GOLD/);
assert.match(banner, /tokens\.card/);
assert.match(banner, /#0E2034/);
assert.doesNotMatch(banner, /tokens\.gradient/);
assert.doesNotMatch(banner, /allowFontScaling=\{false\}/);
assert.match(banner, /accessibilityLiveRegion="polite"/);
assert.match(helpers, /Linking\.canOpenURL|canOpenURL/);
assert.match(helpers, /openURL/);
assert.match(helpers, /getStorefront/);
assert.match(helpers, /getStoreKit/);

const forbidden = /SSO|rostering|FERPA|COPPA|voice-minute|voice minute|buy outside|App Store|19\.99|web checkout/i;
assert.doesNotMatch(banner, forbidden);
assert.doesNotMatch(helpers, forbidden);
assert.doesNotMatch(entry.B2B_COPY.default.link, forbidden);
assert.doesNotMatch(entry.B2B_COPY.inquiry.link, forbidden);

assert.equal(appJson.expo.ios.buildNumber, "115");
assert.match(appConfig, /buildNumber:\s*"115"/);

assert.equal(Object.keys(theme.THEMES).length, 12);
for (const tokens of Object.values(theme.THEMES)) {
  const gold = tokens.isDark ? tab.NIGHT_STUDIO_GOLD.darkActive : tab.NIGHT_STUDIO_GOLD.lightActive;
  const card = tokens.id === "theme:default" ? "#0E2034" : tokens.card;
  for (const [label, background] of [["bg", tokens.bg], ["card", tokens.card], ["banner card", card]]) {
    const ratio = contrast.contrastRatio(gold, background);
    assert.ok(
      ratio >= contrast.CONTRAST_AA,
      `${tokens.name}: Night Studio B2B gold ${gold} on ${label} ${background} is ${ratio.toFixed(2)}`,
    );
  }
  const titleRatio = contrast.contrastRatio(tokens.cardText, card);
  assert.ok(
    titleRatio >= contrast.CONTRAST_AA,
    `${tokens.name}: banner title ${tokens.cardText} on ${card} is ${titleRatio.toFixed(2)}`,
  );
  const borderRatio = contrast.contrastRatio(gold, card);
  assert.ok(
    borderRatio >= 3,
    `${tokens.name}: banner border ${gold} on ${card} is ${borderRatio.toFixed(2)}`,
  );
}

(async () => {
  assert.equal(await entry.resolveB2BVariant("web"), "default");
  assert.equal(await entry.resolveB2BVariant("android"), "default");
  assert.equal(await entry.resolveB2BVariant("ios", async () => "USA"), "default");
  assert.equal(await entry.resolveB2BVariant("ios", async () => "FRA"), "inquiry");
  assert.equal(await entry.resolveB2BVariant("ios", async () => { throw new Error("offline"); }), "inquiry");
  assert.equal(await entry.resolveB2BVariant("ios", async () => ""), "inquiry");

  const opened = await entry.openB2BPricing("night-studio-home");
  assert.equal(opened.ok, true);
  assert.equal(opened.url, homeUrl);
  assert.deepEqual(linkingCalls, [
    ["canOpenURL", homeUrl],
    ["openURL", homeUrl],
  ]);

  const blocked = await entry.openB2BPricing("night-studio-home", {
    canOpenURL: async () => false,
    openURL: async () => {
      throw new Error("should not open");
    },
  });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.url, homeUrl);

  const failed = await entry.openB2BPricing("night-studio-paywall", {
    canOpenURL: async () => true,
    openURL: async () => {
      throw new Error("blocked");
    },
  });
  assert.equal(failed.ok, false);
  assert.equal(failed.url, paywallUrl);

  const insecure = await entry.openB2BPricing("night-studio-home", {
    baseUrl: "http://example.com/institutional",
  });
  assert.equal(insecure.ok, false);

  console.log("PASS: Night Studio B2B banner copy, storefront fallback, https links, and 12-theme AA contrast");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
