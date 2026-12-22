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
assert.match(pricing.planById("pro-monthly").perks.join(" "), /Quarterly review from a real instructor/);
assert.match(pricing.planById("pro-monthly").perks.join(" "), /Priority AI coaching \+ your personal practice roadmap/);
assert.match(pricing.planById("pro-monthly").perks.join(" "), /Offline downloads \+ early access to new studios/);
assert.doesNotMatch(pricing.planById("pro-monthly").perks.join(" "), /Day-1 Pro perks/);
assert.doesNotMatch(pricing.planById("pro-annual").perks.join(" "), /Day-1 Pro perks/);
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

const paused = demo.pauseDemoClock(started, 10_000 + 90_000);
assert.equal(paused.paused, true);
assert.equal(paused.startedAt, null);
assert.equal(demo.elapsedSeconds(paused, 10_000 + 400_000), 90);
assert.equal(demo.isDemoExpired(paused, 10_000 + 900_000), false);
const resumed = demo.resumeDemoClock(paused, 10_000 + 400_000);
assert.equal(resumed.paused, false);
assert.equal(demo.elapsedSeconds(resumed, 10_000 + 430_000), 120);
const pausedMerge = demo.mergeServerDemoStatus(paused, { elapsedSeconds: 90, started: true }, 10_000 + 500_000);
assert.equal(pausedMerge.clock.paused, true);
assert.equal(pausedMerge.clock.startedAt, null);
assert.equal(demo.elapsedSeconds(pausedMerge.clock, 10_000 + 800_000), 90);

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
assert.match(paywall, /useState<NightStudioPeriod>\("annual"\)/);
assert.match(paywall, /NIGHT_STUDIO_PLAN_GUIDANCE/);
assert.equal(
  pricing.NIGHT_STUDIO_PLAN_GUIDANCE,
  "Annual Premium is the preferred choice for most users, while Pro Annual is built for serious learners and creators honing their craft",
);
assert.deepEqual(pricing.planById("standard-annual").perks[0], "10 guided sessions / month");
assert.deepEqual(pricing.planById("premium-annual").perks[0], "20 guided sessions + 60 min spoken coaching / month");
assert.deepEqual(pricing.planById("pro-annual").perks[0], "50 guided sessions + 150 min spoken coaching / month");
assert.deepEqual(pricing.planById("standard-annual").perks, [
  "10 guided sessions / month",
  "Full lessons in all 9 Night Studio studios",
  "Written AI coaching",
  "Earn Nova Coins for finished work",
]);
assert.deepEqual(pricing.planById("premium-annual").perks, [
  "20 guided sessions + 60 min spoken coaching / month",
  "Everything in Standard",
  "All 9 interactive studios + spoken AI coaching",
]);
assert.ok(pricing.planById("pro-annual").perks.includes("Quarterly review from a real instructor"));
assert.ok(pricing.planById("pro-annual").perks.includes("Priority AI coaching + your personal practice roadmap"));
assert.ok(pricing.planById("pro-annual").perks.includes("Offline downloads + early access to new studios"));
assert.match(paywall, /What's included\?/);
assert.match(paywall, /NIGHT_STUDIO_INCLUDED_FOOTNOTE/);
assert.equal(
  pricing.NIGHT_STUDIO_INCLUDED_FOOTNOTE,
  "Sessions are guided practice sessions in any of the 9 Night Studio studios. Voice minutes are minutes of spoken AI coaching on Premium and Pro. Both refresh monthly.",
);
assert.doesNotMatch(paywall, /Apple fee|Stripe fee|30%/i);
assert.match(screen, /verifiedWalletRequest\(owner, "night-studio"/);

assert.deepEqual(demo.heartbeatDeltas(15, 0), [15]);
assert.deepEqual(demo.heartbeatDeltas(75, 0), [60, 15]);
assert.deepEqual(demo.heartbeatDeltas(75, 60), [15]);
assert.deepEqual(demo.heartbeatDeltas(40, 40), []);
assert.deepEqual(demo.heartbeatDeltas(40, 55), []);
assert.ok(demo.heartbeatDeltas(600, 0).every((chunk) => chunk >= 0 && chunk <= 60));
assert.equal(demo.heartbeatDeltas(600, 0).reduce((sum, chunk) => sum + chunk, 0), 600);

const parsedUsed = demo.parseDemoStatusPayload({ demoSecondsUsed: 40, remainingSeconds: 560, expired: false });
assert.equal(parsedUsed.elapsedSeconds, 40);
assert.equal(parsedUsed.remainingSeconds, 560);
assert.equal(parsedUsed.expired, false);
const parsedRemaining = demo.parseDemoStatusPayload({ remainingSeconds: 120, expired: false });
assert.equal(parsedRemaining.elapsedSeconds, 480);
assert.equal(parsedRemaining.remainingSeconds, 120);
const parsedLegacy = demo.parseDemoStatusPayload({ elapsed_seconds: 90, expired: false });
assert.equal(parsedLegacy.elapsedSeconds, 90);
const parsedExpired = demo.parseDemoStatusPayload({ demoSecondsUsed: 600, remainingSeconds: 0, expired: true });
assert.equal(parsedExpired.expired, true);
assert.equal(demo.isActiveNightStudioEntitlement({ status: "active", tier: "premium" }), true);
assert.equal(demo.isActiveNightStudioEntitlement({ status: "none", tier: "none", sources: [] }), false);
assert.equal(demo.isActiveNightStudioEntitlement({ status: "canceled", tier: "none", sources: [{ active: true, source: "apple" }] }), true);
assert.equal(demo.isActiveNightStudioEntitlement({ status: "none", tier: "pro" }), true);

(async () => {
  const calls = [];
  const api = load("features/nightStudio/demoApi.ts", {
    "react-native-url-polyfill": { URL },
    "../../app/lib/supabase": {
      supabase: {
        auth: {
          getSession: async () => ({ data: { session: null } }),
        },
      },
    },
  });
  const originalFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).includes("/demo/status")) {
      return { ok: true, json: async () => ({ ok: true, demoSecondsUsed: 25, remainingSeconds: 575, expired: false }) };
    }
    if (String(url).includes("/demo/heartbeat")) {
      const body = JSON.parse(init.body);
      assert.equal(body.elapsed_seconds <= 60, true);
      assert.equal(body.device_key, "guest-device-key-01");
      return { ok: true, json: async () => ({ ok: true, demoSecondsUsed: 25 + body.elapsed_seconds, remainingSeconds: 575 - body.elapsed_seconds, expired: false }) };
    }
    if (String(url).includes("/entitlement")) {
      return { ok: true, json: async () => ({ ok: true, status: "active", tier: "premium", sources: [{ source: "stripe", active: true }] }) };
    }
    return { ok: false, json: async () => ({}) };
  };
  try {
    const status = await api.fetchDemoStatus("guest-device-key-01");
    assert.equal(status.elapsedSeconds, 25);
    assert.equal(calls[0].url.includes("device_key=guest-device-key-01"), true);
    assert.equal(calls[0].init.headers["X-Night-Studio-Device-Key"], "guest-device-key-01");
    assert.equal(calls[0].init.headers.Authorization, undefined);

    const beat = await api.sendDemoHeartbeat({ elapsedSeconds: 15, deviceKey: "guest-device-key-01" });
    assert.equal(beat.elapsedSeconds, 40);
    const heartbeatCall = calls.find((call) => call.url.includes("/demo/heartbeat"));
    const heartbeatBody = JSON.parse(heartbeatCall.init.body);
    assert.equal(heartbeatBody.elapsed_seconds, 15);
    assert.equal(heartbeatBody.device_key, "guest-device-key-01");
    assert.equal(heartbeatCall.init.headers["X-Night-Studio-Device-Key"], "guest-device-key-01");
    assert.equal(await api.sendDemoHeartbeat({ elapsedSeconds: 75, deviceKey: "guest-device-key-01" }), null);

    const guestEntitlement = await api.fetchNightStudioEntitlement("guest-device-key-01");
    assert.equal(guestEntitlement, null);

    const signedIn = load("features/nightStudio/demoApi.ts", {
      "react-native-url-polyfill": { URL },
      "../../app/lib/supabase": {
        supabase: {
          auth: {
            getSession: async () => ({
              data: { session: { access_token: "token", user: { id: "user-1", is_anonymous: false } } },
            }),
          },
        },
      },
    });
    const entitlement = await signedIn.fetchNightStudioEntitlement("guest-device-key-01");
    assert.equal(signedIn.entitlementUnlocksStudio(entitlement), true);
    const entitlementCall = calls.find((call) => call.url.includes("/entitlement"));
    assert.equal(entitlementCall.init.headers.Authorization, "Bearer token");
  } finally {
    global.fetch = originalFetch;
  }
  console.log("PASS: Night Studio demo timer, US storefront gating, and six-tier pricing");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
