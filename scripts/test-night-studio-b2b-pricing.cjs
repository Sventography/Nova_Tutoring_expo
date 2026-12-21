"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");

function load(relative, imports = {}) {
  const filename = path.join(root, relative);
  const output = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  assert.equal(output.diagnostics.length, 0, relative);
  const exports = {};
  new Function("exports", "require", output.outputText)(exports, (name) => {
    if (Object.hasOwn(imports, name)) return imports[name];
    if (name.startsWith(".")) {
      const resolved = path.resolve(path.dirname(filename), name.endsWith(".ts") ? name : `${name}.ts`);
      return load(path.relative(root, resolved), imports);
    }
    throw new Error(`unexpected import ${name} from ${relative}`);
  });
  return exports;
}

const pricing = load("features/nightStudio/b2b/b2bPricing.ts");
const quotes = load("features/nightStudio/b2b/quoteRequest.ts");

function quote(input) {
  const result = pricing.computeQuote(input);
  assert.equal(result.ok, true, result.message);
  return result;
}

assert.equal(quote({ studentSeats: 10 }).line1.totalCents, 18000);
assert.equal(quote({ studentSeats: 49 }).line1.totalCents, 88200);
assert.equal(quote({ studentSeats: 50 }).line1.totalCents, 75000);
assert.equal(quote({ studentSeats: 99 }).line1.totalCents, 148500);
assert.equal(quote({ studentSeats: 249 }).line1.totalCents, 298800);
assert.equal(quote({ studentSeats: 250 }).line1.totalCents, 250000);

const sample = quote({
  studentSeats: 100,
  teacherAdminSeats: 6,
  print: { softcover: 100, hardcover: 0, kits: 0 },
});
assert.equal(sample.line1.unitCents, 1200);
assert.equal(sample.line1.totalCents, 120000);
assert.equal(sample.line2[0].unitCents, 1000);
assert.equal(sample.line2[0].totalCents, 100000);
assert.equal(sample.estimatedTotalCents, 220000);
assert.equal(sample.teacherAdmin.totalCents, 0);
assert.equal(sample.shipping.label, "Pass-through: actual carrier cost, quoted separately");
assert.equal(sample.shipping.cents, null);

const mixed = quote({
  studentSeats: 60,
  teacherAdminSeats: 4,
  print: { softcover: 0, hardcover: 60, kits: 25 },
});
assert.equal(mixed.line1.totalCents, 90000);
assert.equal(mixed.line2.find((line) => line.item === "hardcover").unitCents, 2800);
assert.equal(mixed.line2.find((line) => line.item === "kits").unitCents, 2200);
assert.equal(mixed.estimatedTotalCents, 313000);
assert.equal(mixed.teacherAdmin.count, 4);
assert.equal(mixed.teacherAdmin.totalCents, 0);

const teachersOnly = quote({ studentSeats: 10, teacherAdminSeats: 40 });
assert.equal(teachersOnly.line1.seats, 10);
assert.equal(teachersOnly.line1.totalCents, 18000);
assert.equal(teachersOnly.teacherAdmin.count, 40);
assert.equal(teachersOnly.teacherAdmin.totalCents, 0);

const smallPrint = quote({
  studentSeats: 100,
  print: { softcover: 5, hardcover: 9, kits: 1 },
});
assert.equal(smallPrint.line1.unitCents, 1200);
assert.equal(smallPrint.line2.find((line) => line.item === "softcover").unitCents, 1400);
assert.equal(smallPrint.line2.find((line) => line.item === "hardcover").unitCents, 3200);
assert.equal(smallPrint.line2.find((line) => line.item === "kits").unitCents, 2200);
assert.equal(smallPrint.line2.every((line) => line.confirmedOnQuote), true);
assert.equal(smallPrint.estimatedTotalCents, 120000 + 5 * 1400 + 9 * 3200 + 1 * 2200);

const perItem = quote({
  studentSeats: 10,
  print: { softcover: 100, hardcover: 50, kits: 9 },
});
assert.equal(perItem.line1.unitCents, 1800);
assert.equal(perItem.line2.find((line) => line.item === "softcover").tier, "100+");
assert.equal(perItem.line2.find((line) => line.item === "softcover").unitCents, 1000);
assert.equal(perItem.line2.find((line) => line.item === "hardcover").tier, "50-99");
assert.equal(perItem.line2.find((line) => line.item === "hardcover").unitCents, 2800);
assert.equal(perItem.line2.find((line) => line.item === "kits").tier, "1-9");
assert.equal(perItem.line2.find((line) => line.item === "kits").unitCents, 2200);

const tooSmall = pricing.computeQuote({ studentSeats: 9 });
assert.equal(tooSmall.ok, false);
assert.equal(tooSmall.error, "minimum_seats");
assert.match(tooSmall.message, /10 student seats/);

assert.equal(pricing.computeQuote({ studentSeats: 10.5 }).ok, false);
assert.equal(pricing.computeQuote({ studentSeats: "10" }).ok, false);
assert.equal(pricing.computeQuote({ studentSeats: 10, teacherAdminSeats: -1 }).ok, false);
assert.equal(pricing.computeQuote({ studentSeats: 10, print: { softcover: 1.2 } }).ok, false);
assert.equal(pricing.computeQuote({ studentSeats: 100001 }).ok, false);
assert.equal(pricing.printRateCents("softcover", 49), 1400);
assert.equal(pricing.printRateCents("softcover", 50), 1200);
assert.equal(pricing.printRateCents("hardcover", 99), 2800);
assert.equal(pricing.printRateCents("kits", 100), 1600);

const validForm = {
  organizationName: "Westside Conservatory of Music",
  organizationType: "Music Studio",
  studentSeats: "100",
  teacherAdminSeats: "6",
  softcover: "5",
  hardcover: "0",
  kits: "0",
  billingMethod: "Direct Invoice",
  poNumber: "",
  contactName: "Alex Rivera",
  contactEmail: "alex@westside.example",
  contactPhone: "",
  shipping: {
    line1: "100 Studio Way",
    line2: "",
    city: "Austin",
    state: "TX",
    zip: "78701",
    country: "United States",
  },
  notes: "",
  requestType: "quote",
  consent: true,
  website: "",
  src: "night-studio-home",
};
const accepted = quotes.validateQuoteForm(validForm);
assert.equal(accepted.ok, true, JSON.stringify(accepted.errors || {}));
assert.equal(accepted.payload.print.softcover, 5);
assert.equal(accepted.quote.line2[0].confirmedOnQuote, true);
assert.equal(accepted.payload.teacherAdminSeats, 6);
assert.equal(accepted.payload.billingMethod, "invoice");
assert.equal(accepted.payload.shippingAddress.line1, "100 Studio Way");
assert.equal(Object.hasOwn(accepted.payload, "shipping"), false);

const serializedInvoice = JSON.parse(JSON.stringify(accepted.payload));
assert.equal(serializedInvoice.billingMethod, "invoice");
assert.deepEqual(serializedInvoice.shippingAddress, {
  line1: "100 Studio Way",
  line2: "",
  city: "Austin",
  state: "TX",
  zip: "78701",
  country: "United States",
});
assert.equal(Object.hasOwn(serializedInvoice, "shipping"), false);

for (const [label, value] of [
  ["Direct Invoice", "invoice"],
  ["ACH", "ach"],
  ["Purchase Order (PO)", "po"],
]) {
  const mapped = quotes.validateQuoteForm({
    ...validForm,
    billingMethod: label,
    poNumber: value === "po" ? "PO-100" : "",
  });
  assert.equal(mapped.ok, true, JSON.stringify(mapped.errors || {}));
  const body = JSON.parse(JSON.stringify(mapped.payload));
  assert.equal(body.billingMethod, value);
  assert.equal(["invoice", "ach", "po"].includes(body.billingMethod), true);
  assert.equal(body.shippingAddress.city, "Austin");
  assert.equal(Object.hasOwn(body, "shipping"), false);
}

const underMin = quotes.validateQuoteForm({ ...validForm, studentSeats: "9", softcover: "0" });
assert.equal(underMin.ok, false);
assert.match(underMin.errors.studentSeats, /10 student seats/);

assert.equal(quotes.getB2BBackendBase({}), "https://nove-tutoring-backend.onrender.com");
assert.equal(
  quotes.getB2BBackendBase({ EXPO_PUBLIC_BACKEND_URL: "https://nove-tutoring-backend.onrender.com/" }),
  "https://nove-tutoring-backend.onrender.com",
);

const page = fs.readFileSync(path.join(root, "features/nightStudio/b2b/InstitutionalPricing.tsx"), "utf8");
const route = fs.readFileSync(path.join(root, "app/night-studio/institutional.tsx"), "utf8");
const alias = fs.readFileSync(path.join(root, "app/b2b-pricing.tsx"), "utf8");
const vercel = JSON.parse(fs.readFileSync(path.join(root, "vercel.json"), "utf8"));
const appJson = JSON.parse(fs.readFileSync(path.join(root, "app.json"), "utf8"));
const studio = fs.readFileSync(path.join(root, "app/night-studio.tsx"), "utf8");

assert.match(route, /InstitutionalPricing/);
assert.match(alias, /Redirect href="\/night-studio\/institutional"/);
assert.equal(fs.existsSync(path.join(root, "app/night-studio.tsx")), true);
assert.match(studio, /Night Studio/);
assert.equal(appJson.expo.ios.buildNumber, "115");
assert.equal(appJson.expo.web.output, "static");
assert.equal(
  vercel.redirects.some(
    (entry) => entry.source === "/b2b-pricing" && entry.destination === "/night-studio/institutional",
  ),
  true,
);
assert.match(page, /Individual learners: see Night Studio plans in the app/);
assert.match(page, /contact.novatutoring@gmail.com|B2B_CONTACT_EMAIL/);
assert.match(page, /Pass-through: actual carrier cost, quoted separately|SHIPPING_LABEL/);
assert.match(page, /confirmed on quote|SMALL_PRINT_NOTE/);
assert.match(page, /\/api\/b2b\/quote-request|submitQuoteRequest/);
assert.doesNotMatch(page, /\bSSO\b|FERPA|COPPA|voice-minute|Instant Checkout|Credit \/ Debit Card|0% Apple/i);
assert.doesNotMatch(page, /\$19\.99|consumer web price/i);
assert.doesNotMatch(page, /MOST POPULAR FOR SCHOOLS/);
assert.match(page, /Direct Invoice/);
assert.match(page, /Purchase Order \(PO\)/);
assert.equal(pricing.SEAT_TIERS[0].segment, "Studio / Tutoring Center");

const manifest = require("expo-router/build/routes-manifest").createRoutesManifest(
  [
    "./night-studio.tsx",
    "./night-studio/institutional.tsx",
    "./b2b-pricing.tsx",
    "./_layout.tsx",
  ],
  {},
);
const pages = manifest.htmlRoutes.map((entry) => entry.page);
assert.equal(pages.includes("/night-studio"), true);
assert.equal(pages.includes("/night-studio/institutional"), true);
assert.equal(pages.includes("/b2b-pricing"), true);

(async () => {
  let posted = null;
  const result = await quotes.submitQuoteRequest(accepted.payload, async (url, init) => {
    posted = { url: String(url), body: JSON.parse(String(init.body)) };
    return {
      status: 201,
      ok: true,
      text: async () => JSON.stringify({ requestId: "b2b_contract", status: "received" }),
    };
  });
  assert.equal(result.ok, true);
  assert.match(posted.url, /\/api\/b2b\/quote-request$/);
  assert.equal(posted.body.billingMethod, "invoice");
  assert.equal(posted.body.shippingAddress.zip, "78701");
  assert.equal(Object.hasOwn(posted.body, "shipping"), false);
  assert.equal(["Direct Invoice", "ACH", "Purchase Order (PO)"].includes(posted.body.billingMethod), false);
  console.log("night studio b2b pricing tests passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
