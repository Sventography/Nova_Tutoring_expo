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
    if (name.startsWith("./") || name.startsWith("../")) {
      const resolved = path.resolve(path.dirname(filename), name);
      const next = fs.existsSync(resolved) ? resolved
        : fs.existsSync(resolved + ".ts") ? resolved + ".ts"
        : resolved + ".tsx";
      return load(path.relative(root, next), imports);
    }
    throw new Error("unexpected import " + name + " from " + relative);
  });
  return exports;
}

const pricing = load("features/nightStudio/pricing.ts");
const storefront = load("features/nightStudio/storefront.ts");
const demo = load("features/nightStudio/demoTimer.ts");
const urls = load("features/nightStudio/urls.ts", {
  "react-native-url-polyfill": { URL },
});

assert.equal(pricing.NIGHT_STUDIO_PLANS.length, 6);
assert.deepEqual(
  pricing.plansForPeriod("monthly").map((plan) => [plan.name, plan.priceLabel]),
  [["Standard", "$19.99/mo"], ["Premium", "$29.99/mo"], ["Pro", "$49.99/mo"]],
);
assert.deepEqual(
  pricing.plansForPeriod("annual").map((plan) => [plan.name, plan.priceLabel]),
  [["Standard", "$79.99/yr"], ["Premium", "$239.99/yr"], ["Pro", "$399.99/yr"]],
);
assert.deepEqual(pricing.preferredPlans().map((plan) => plan.id), ["premium-annual"]);
assert.equal(pricing.planById("premium-annual").preferred, true);
assert.equal(pricing.NIGHT_STUDIO_PLANS.filter((plan) => plan.preferred).length, 1);
assert.match(pricing.planById("pro-annual").perks.join(" "), /Pro Member profile badge/);
assert.match(pricing.planById("pro-monthly").perks.join(" "), /Day-1 Pro perks/);
assert.equal(new Set(pricing.NIGHT_STUDIO_PRODUCT_IDS).size, 6);

assert.equal(storefront.isUsStorefront("US"), true);
assert.equal(storefront.isUsStorefront("usa"), true);
assert.equal(storefront.isUsStorefront("USA"), true);
assert.equal(storefront.isUsStorefront("CA"), false);
assert.equal(storefront.isUsStorefront("GB"), false);
assert.equal(storefront.isUsStorefront(null), false);
assert.equal(storefront.shouldShowWebCheckout("US"), true);
assert.equal(storefront.shouldShowWebCheckout("DE"), false);
assert.equal(storefront.webSavingsPercent("standard"), 5);
assert.equal(storefront.webSavingsPercent("premium"), 8);
assert.equal(storefront.webSavingsPercent("pro"), 10);
assert.match(storefront.webSavingsCopy(), /Save 5% on Standard/);
assert.match(storefront.webSavingsCopy(), /8% on Premium/);
assert.match(storefront.webSavingsCopy(), /10% on Pro/);
assert.doesNotMatch(storefront.webSavingsCopy(), /Apple|Stripe|fee/i);
assert.equal(storefront.b2bBannerCopy("US").title, "Schools, Studios & Teams");
assert.equal(storefront.b2bBannerCopy("FR").title, "Institutional & School Licensing Inquiry");
assert.equal(storefront.b2bBannerCopy("FR").action, "Bulk Quotes →");

assert.equal(
  urls.nightStudioWebPricingUrl({}),
  "https://nova-tutoring-expo-3.vercel.app/night-studio/pricing",
);
assert.equal(
  urls.nightStudioB2bUrl({}),
  "https://nova-tutoring-expo-3.vercel.app/night-studio/institutional",
);
assert.equal(
  urls.nightStudioWebPricingUrl({ EXPO_PUBLIC_NIGHT_STUDIO_WEB_PRICING_URL: "https://example.test/pricing" }),
  "https://example.test/pricing",
);
assert.equal(
  urls.nightStudioWebPricingUrl({ EXPO_PUBLIC_NIGHT_STUDIO_WEB_PRICING_URL: "http://example.test/pricing" }),
  "https://nova-tutoring-expo-3.vercel.app/night-studio/pricing",
);

assert.equal(demo.DEMO_LIMIT_SECONDS, 600);
assert.equal(demo.canStartDemo(false, false), false);
assert.equal(demo.canStartDemo(true, false), false);
assert.equal(demo.canStartDemo(false, true), false);
assert.equal(demo.canStartDemo(true, true), true);

const idle = demo.emptyDemoClock();
assert.equal(demo.startDemoClock(idle, "", "photo-1", 1_000).started, false);
assert.equal(demo.startDemoClock(idle, "photo", "", 1_000).started, false);
const browsing = demo.persistElapsed(idle, 50_000);
assert.equal(browsing.started, false);
assert.equal(demo.elapsedSeconds(browsing, 50_000), 0);
assert.equal(demo.isDemoExpired(browsing, 50_000), false);

const started = demo.startDemoClock(idle, "photo", "photo-1", 10_000);
assert.equal(started.started, true);
assert.equal(demo.elapsedSeconds(started, 10_000), 0);
assert.equal(demo.remainingSeconds(started, 10_000), 600);
assert.equal(demo.elapsedSeconds(started, 10_000 + 125_000), 125);
assert.equal(demo.isDemoExpired(started, 10_000 + 599_000), false);
assert.equal(demo.isDemoExpired(started, 10_000 + 600_000), true);
assert.equal(demo.isDemoExpired(started, 10_000 + 900_000), true);
assert.equal(demo.isDemoExpired(started, 10_000 + 900_000, true), false);
assert.equal(demo.remainingSeconds(started, 10_000 + 900_000), 0);

const restarted = demo.persistElapsed(started, 10_000 + 240_000);
assert.equal(restarted.elapsedSeconds, 240);
assert.equal(demo.elapsedSeconds(restarted, 10_000 + 240_000), 240);

const merged = demo.mergeServerDemoStatus(started, { elapsedSeconds: 400, started: true }, 10_000 + 10_000);
assert.equal(merged.clock.elapsedSeconds, 400);
assert.equal(merged.subscribed, false);
const paid = demo.mergeServerDemoStatus(started, { subscribed: true, elapsedSeconds: 20 }, 20_000);
assert.equal(paid.subscribed, true);
assert.equal(demo.demoBadgeLabel(idle, 0, false), "10-minute free demo");
assert.equal(demo.formatDemoClock(125), "2:05");

const screen = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");
const splash = fs.readFileSync(path.join(root, "features/nightStudio/NightStudioSplash.tsx"), "utf8");
const tour = fs.readFileSync(path.join(root, "features/nightStudio/NovaStudioTour.tsx"), "utf8");
const paywall = fs.readFileSync(path.join(root, "features/nightStudio/DemoPaywallModal.tsx"), "utf8");
assert.match(screen, /NightStudioSplash/);
assert.match(screen, /Enter Night Studio|enterWorkspace/);
assert.match(screen, /useNightStudioDemo/);
assert.match(screen, /startLesson/);
assert.match(screen, /View Plans|onPlans/);
assert.match(splash, /Enter Night Studio/);
assert.match(tour, /1 of|of \{NIGHT_STUDIO_TOUR_STEPS.length\}|Got it/);
assert.match(tour, /Skip/);
assert.match(paywall, /Preferred/);
assert.match(paywall, /shouldShowWebCheckout/);
assert.doesNotMatch(paywall, /Apple fee|Stripe fee|30%/i);
assert.match(screen, /verifiedWalletRequest\(owner, "night-studio"/);

console.log("PASS: Night Studio demo timer, US storefront gating, and six-tier pricing");
