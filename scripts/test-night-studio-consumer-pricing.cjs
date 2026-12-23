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
    ["standard", "10 guided sessions / month"],
    ["premium", "20 guided sessions + 60 min spoken coaching / month"],
    ["pro", "50 guided sessions + 150 min spoken coaching / month"],
    ["standard", "10 guided sessions / month"],
    ["premium", "20 guided sessions + 60 min spoken coaching / month"],
    ["pro", "50 guided sessions + 150 min spoken coaching / month"],
  ],
);
const PRO_PERKS = [
  "Quarterly review from a real instructor",
  "Priority AI coaching + your personal practice roadmap",
  "Offline downloads + early access to new studios",
];
for (const id of ["pro_monthly", "pro_annual"]) {
  const plan = catalog.NIGHT_STUDIO_PLANS.find((item) => item.id === id);
  for (const perk of PRO_PERKS) assert.ok(plan.perks.includes(perk), id + " missing " + perk);
  assert.equal(plan.perks.includes("3 Day-1 Pro perks"), false);
  assert.equal(plan.perks.includes("Three Day-1 Pro perks"), false);
}
assert.deepEqual(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "standard_monthly").perks,
  ["Full lessons in all 9 Night Studio studios", "Written AI coaching"],
);
assert.equal(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "standard_monthly").blurb,
  "Core Night Studio practice with written AI coaching, for one learner.",
);
assert.deepEqual(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "premium_monthly").perks,
  ["20 guided sessions / month", "60 min of spoken AI coaching / month", "Everything in Standard", "All 9 interactive studios + spoken AI coaching"],
);
assert.equal(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "premium_annual").blurb,
  "More studio time, plus spoken AI coaching that talks you through practice.",
);
assert.equal(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "pro_monthly").blurb,
  "The most studio time and spoken coaching, plus the Pro Member badge, instructor review, and offline downloads.",
);
assert.equal(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "pro_annual").blurb,
  "Includes the Pro Member profile badge, a quarterly instructor review, and early access to new studios.",
);
assert.equal(
  catalog.NIGHT_STUDIO_PLANS.find((plan) => plan.id === "standard_monthly").perks.includes("10 guided sessions / month"),
  false,
);
assert.doesNotMatch(
  catalog.NIGHT_STUDIO_PLANS.map((plan) => plan.blurb).join("\n"),
  /all three Pro perks/,
);
assert.equal(
  catalog.NIGHT_STUDIO_INCLUDED_FOOTNOTE,
  "Sessions are guided practice sessions in any of the 9 Night Studio studios. Voice minutes are minutes of spoken AI coaching on Premium and Pro. Both refresh monthly.",
);

assert.match(pricing, /#070709/);
assert.match(pricing, /#0E0F14/);
assert.match(pricing, /#D4AF37/);
assert.match(pricing, /#F3D37A/);
assert.match(pricing, /Preferred/);
assert.match(pricing, /NIGHT_STUDIO_PLAN_GUIDANCE/);
assert.match(pricing, /plan\.caps/);
assert.match(pricing, /plan\.perks\.map/);
assert.doesNotMatch(pricing, /plan\.perks\.filter\(\(perk\) => !plan\.caps\.includes\(perk\)\)/);
assert.match(pricing, /What's included\?/);
assert.match(pricing, /NIGHT_STUDIO_INCLUDED_FOOTNOTE/);
assert.doesNotMatch(pricing, /3 Day-1 Pro perks|Three Day-1 Pro perks/);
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
