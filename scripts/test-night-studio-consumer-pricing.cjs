"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.join(__dirname, "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");

function load(relative) {
  const filename = path.join(root, relative);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", output)(exports, (name) => {
    throw new Error("unexpected import " + name + " from " + relative);
  });
  return exports;
}

const catalog = load("app/_lib/nightStudioConsumerPlans.ts");
const pricing = read("app/night-studio/pricing.tsx");
const success = read("app/night-studio/checkout/success.tsx");
const cancel = read("app/night-studio/checkout/cancel.tsx");
const studio = read("app/night-studio.tsx");
const sql = read("supabase/pending-review/20261221190000_night_studio_entitlements_and_demo.sql");

assert.equal(catalog.NIGHT_STUDIO_PLANS.length, 6);
assert.deepEqual(
  catalog.NIGHT_STUDIO_PLANS.map((plan) => [plan.id, plan.webPrice, plan.iapPrice, plan.webSavingsLabel]),
  [
    ["standard_monthly", "$18.99/mo", "$19.99", "Save 5% / $1.00/mo vs. in-app"],
    ["premium_monthly", "$27.59/mo", "$29.99", "Save 8% / $2.40/mo vs. in-app"],
    ["pro_monthly", "$44.99/mo", "$49.99", "Save 10% / $5.00/mo vs. in-app"],
    ["standard_annual", "$75.99/yr", "$79.99", "Save 5% / $4.00 vs. in-app annual"],
    ["premium_annual", "$220.79/yr", "$239.99", "Save 8% / $19.20 vs. in-app annual"],
    ["pro_annual", "$359.99/yr", "$399.99", "Save 10% / $40.00 vs. in-app annual"],
  ],
);
assert.equal(catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "standard_annual").combinedAnnualSavings, "$163.89/yr total saved vs. monthly in-app");
assert.equal(catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "premium_annual").combinedAnnualSavings, "$139.09/yr total saved vs. monthly in-app");
assert.equal(catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "pro_annual").combinedAnnualSavings, "$239.89/yr total saved vs. monthly in-app");
assert.equal(catalog.NIGHT_STUDIO_PLANS.filter((plan) => plan.preferred).map((plan) => plan.id).join(), "premium_annual");
assert.deepEqual(
  catalog.NIGHT_STUDIO_PACKS.map((pack) => [pack.name, pack.webPrice, pack.eligibility]),
  [
    ["5-session top-up", "$7.99", "Standard and above"],
    ["60 voice minutes", "$9.99", "Premium and Pro"],
    ["150 voice minutes", "$19.99", "Premium and Pro"],
  ],
);
assert.equal(catalog.NIGHT_STUDIO_INSTITUTIONAL_PATH, "/night-studio/institutional");
assert.equal(
  catalog.NIGHT_STUDIO_PLAN_GUIDANCE,
  "Annual Premium is the preferred choice for most users, while Pro Annual is built for serious learners and creators honing their craft.",
);
assert.deepEqual(
  catalog.NIGHT_STUDIO_PLANS.map((plan) => [plan.tier, plan.caps]),
  [
    ["standard", "10 sessions"],
    ["premium", "20 sessions + 60 voice min"],
    ["pro", "50 sessions + 150 voice min"],
    ["standard", "10 sessions"],
    ["premium", "20 sessions + 60 voice min"],
    ["pro", "50 sessions + 150 voice min"],
  ],
);
assert.ok(catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "pro_monthly").perks.includes("3 Day-1 Pro perks"));
assert.ok(catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "pro_annual").perks.includes("3 Day-1 Pro perks"));

assert.match(pricing, /#070709/);
assert.match(pricing, /#0E0F14/);
assert.match(pricing, /#D4AF37/);
assert.match(pricing, /#F3D37A/);
assert.match(pricing, /Preferred/);
assert.match(pricing, /NIGHT_STUDIO_PLAN_GUIDANCE/);
assert.match(pricing, /plan\.caps/);
assert.match(pricing, /3 Day-1 Pro perks|plan\.perks/);
assert.match(pricing, /Schools, Studios & Teams/);
assert.match(pricing, /Manage Subscription/);
assert.match(pricing, /textDecorationLine: "line-through"/);
const visibleCopy = [...pricing.matchAll(/<Text[^>]*>([\s\S]*?)<\/Text>/g)].map((match) => match[1]).join("\n");
assert.doesNotMatch(visibleCopy, /Stripe|Apple fee|30%|15%/i);
assert.doesNotMatch(visibleCopy, /SSO|FERPA|COPPA|rostering/i);
assert.match(success, /night-studio\/pricing/);
assert.match(cancel, /Checkout canceled/);
assert.doesNotMatch(studio, /night-studio\/pricing/);
assert.match(sql, /enable row level security/);
assert.match(sql, /night_studio_entitlements/);
assert.match(sql, /night_studio_demo_usage/);
assert.match(sql, /Pending review only/);

console.log("PASS: Night Studio consumer pricing copy, routes, and pending-review SQL");
