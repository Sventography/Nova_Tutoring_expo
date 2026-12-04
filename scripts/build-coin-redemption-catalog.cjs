const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
require.extensions[".ts"] = (mod, filename) => mod._compile(
  ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
for (const extension of [".png", ".jpg", ".webp", ".jpeg", ".gif"]) require.extensions[extension] = mod => { mod.exports = 0; };
const { catalog, isRetiredNeonBundle } = require("../app/_lib/catalog.ts");
const { COMPANIONS } = require("../app/_lib/companionsCatalog.ts");
const { canonId } = require("../app/_lib/canonId.ts");
const rows = new Map();
const sqlText = value => "'" + String(value).replaceAll("'", "''") + "'";
const array = values => "array[" + [...new Set(values)].filter(Boolean).map(sqlText).join(",") + "]::text[]";
for (const item of [...catalog, ...COMPANIONS]) {
  if (!["theme", "cursor", "bundle", "companions"].includes(item.category) ||
      item.meta?.comingSoon || isRetiredNeonBundle(item.id)) continue;
  const price = item.priceCoins ?? item.coinPrice;
  if (!Number.isSafeInteger(price) || price <= 0) continue;
  const id = canonId(item.id);
  const grant = item.meta?.grantId;
  const tail = id.split(":")[1];
  const prefix = id.split(":")[0];
  const aliases = [item.id, grant, canonId(grant), item.meta?.iapProductId];
  if (tail) aliases.push(prefix + "_" + tail.replaceAll("-", "_"), prefix + ":" + tail.replaceAll("-", "_"));
  const grants = [...(item.meta?.bundleGrants ?? [])].map(canonId);
  if (grant) grants.push(canonId(grant));
  rows.set(id, `(${sqlText(id)},${price},true,${array(aliases)},${array(grants)},${["theme", "cursor"].includes(item.category)})`);
}
const output = "-- Generated from the shipped virtual Shop catalog.\nbegin;\ninsert into public.nova_wallet_catalog(item_id,coin_price,enabled,aliases,grant_ids,deal) values\n" +
  [...rows.values()].join(",\n") +
  "\non conflict(item_id) do update set coin_price=excluded.coin_price,enabled=excluded.enabled,aliases=excluded.aliases,grant_ids=excluded.grant_ids,deal=excluded.deal;\ncommit;\n";
const target = path.join(__dirname, "verified-coin-redemption-catalog.sql");
if (process.argv.includes("--check")) {
  if (fs.readFileSync(target, "utf8") !== output) throw Error("Shop catalog differs from the server seed.");
} else fs.writeFileSync(target, output);
