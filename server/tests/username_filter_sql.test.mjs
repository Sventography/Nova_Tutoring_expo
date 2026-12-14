import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
let PGlite;
try {
  ({ PGlite } = await import(process.env.PGLITE_PATH || "@electric-sql/pglite"));
} catch {
  console.log("SKIP pglite is not installed");
  process.exit(0);
}

const sql = readFileSync(
  resolve(root, "supabase/pending-review/20261214023000_username_filter.sql"),
  "utf8"
);
const cases = JSON.parse(readFileSync(0, "utf8"));
const db = new PGlite();
await db.exec(`
  create table public.profiles (
    id uuid primary key,
    username text,
    note text
  );
  create table public.coins_leaderboard (
    user_id uuid primary key,
    display_name text,
    coins integer
  );
`);
await db.exec(sql);

let failures = 0;
for (const item of cases) {
  const row = await db.query("select public.username_is_allowed($1) as ok", [item.name]);
  if (row.rows[0].ok !== item.allowed) {
    failures += 1;
    console.error("MISMATCH", JSON.stringify(item.name), row.rows[0].ok, item.allowed);
  }
}

const id = "11111111-1111-1111-1111-111111111111";
await db.query("insert into public.profiles(id, username) values ($1, 'Sam')", [id]);
let message = "";
try {
  await db.query("update public.profiles set username = 'f_u_c_k' where id = $1", [id]);
} catch (error) {
  message = String(error.message || error);
}
const stored = await db.query("select username from public.profiles where id = $1", [id]);
if (!message.includes("That name isn't allowed. Please pick a different one.") || stored.rows[0].username !== "Sam") {
  failures += 1;
  console.error("trigger did not keep the saved name", message, stored.rows);
}

await db.exec("set session_replication_role = replica");
await db.query("insert into public.profiles(id, username) values ('22222222-2222-2222-2222-222222222222', 'Molly')");
await db.exec("set session_replication_role = origin");
await db.query("update public.profiles set note = 'kept' where id = '22222222-2222-2222-2222-222222222222'");
const legacy = await db.query("select username, note from public.profiles where id = '22222222-2222-2222-2222-222222222222'");
if (legacy.rows[0].username !== "Molly" || legacy.rows[0].note !== "kept") {
  failures += 1;
  console.error("existing name was rewritten", legacy.rows[0]);
}

let leaderboardBlocked = false;
try {
  await db.query(
    "insert into public.coins_leaderboard(user_id, display_name, coins) values ('33333333-3333-3333-3333-333333333333', 'sh1t', 1)"
  );
} catch (error) {
  leaderboardBlocked = String(error.message || error).includes("That name isn't allowed");
}
if (!leaderboardBlocked) {
  failures += 1;
  console.error("leaderboard display name was stored");
}

if (failures) {
  console.error(failures + " sql failure(s)");
  process.exit(1);
}
console.log("sql ok", cases.length);
