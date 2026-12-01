"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const { ensureLfsAssets } = require("./ensure-lfs-assets.cjs");

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nova-lfs-test-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [key, value] of Object.entries({
    PATH: "", // Exercise the download fallback even if git-lfs is installed.
    VERCEL_GIT_REPO_OWNER: "test", VERCEL_GIT_REPO_SLUG: "fixture",
    VERCEL_GIT_COMMIT_SHA: "",
  })) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }
  function pointer(name, bytes, size = bytes.length) {
    const oid = createHash("sha256").update(bytes).digest("hex");
    const body = `version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize ${size}\n`;
    const file = path.join(root, name);
    fs.writeFileSync(file, body);
    return { file, oid, body };
  }
  return { root, pointer };
}

test("one download per OID, with verified partial progress after an interrupted build", async (t) => {
  const { root, pointer } = fixture(t);
  const first = Buffer.from("lesson audio");
  const last = Buffer.from("lesson image");
  const one = pointer("a", first);
  pointer("b", first);
  const three = pointer("c", last);
  let damaged = true;
  const batches = [];
  const downloads = [];
  t.mock.method(global, "fetch", async (url, options) => {
    if (options?.method === "POST") {
      const { objects } = JSON.parse(options.body);
      batches.push(objects.map((o) => o.oid));
      return Response.json({ objects: objects.map((o) => ({ ...o,
        actions: { download: { href: `https://fixture.invalid/${o.oid}` } },
      })) });
    }
    const oid = new URL(url).pathname.slice(1);
    downloads.push(oid);
    if (oid === one.oid) return new Response(first);
    assert.equal(oid, three.oid);
    return new Response(damaged ? Buffer.alloc(last.length) : last);
  });
  await assert.rejects(ensureLfsAssets(root), /digest|sha-?256/i);
  assert.deepEqual(batches, [[one.oid, three.oid]]);
  assert.deepEqual(downloads, [one.oid, three.oid]);
  assert.deepEqual(fs.readFileSync(one.file), first);
  assert.deepEqual(fs.readFileSync(path.join(root, "b")), first);
  assert.equal(fs.readFileSync(three.file, "utf8"), three.body);
  damaged = false;
  assert.deepEqual(await ensureLfsAssets(root), { materialized: 1, method: "github-lfs" });
  assert.deepEqual(batches[1], [three.oid]);
  assert.deepEqual(fs.readFileSync(three.file), last);
  assert.deepEqual(await ensureLfsAssets(root), { materialized: 0, method: "none" });
});

test("a failed batch never echoes the provider response", async (t) => {
  const { root, pointer } = fixture(t);
  const p = pointer("lesson", "sample");
  t.mock.method(global, "fetch", async () => new Response("sensitive provider response", { status: 403 }));
  await assert.rejects(ensureLfsAssets(root), (error) => {
    assert.match(error.message, /403/);
    assert.doesNotMatch(error.message, /sensitive provider response/);
    return true;
  });
  assert.equal(fs.readFileSync(p.file, "utf8"), p.body);
});

test("a batch outage downloads one verified media object for duplicate paths", async (t) => {
  const { root, pointer } = fixture(t);
  process.env.VERCEL_GIT_COMMIT_SHA = "abcd";
  const bytes = Buffer.from("lesson clip");
  pointer("a #1", bytes);
  pointer("b #2", bytes);
  const warnings = [];
  const downloads = [];
  t.mock.method(console, "warn", (...parts) => warnings.push(parts.join(" ")));
  t.mock.method(global, "fetch", async (url, options) => {
    if (options?.method === "POST") return new Response("private signed-link detail", { status: 503 });
    downloads.push(new URL(url));
    return new Response(bytes);
  });
  assert.deepEqual(await ensureLfsAssets(root), { materialized: 2, method: "github-lfs" });
  assert.equal(downloads.length, 1);
  assert.equal(downloads[0].hostname, "media.githubusercontent.com");
  assert.equal(downloads[0].hash, "");
  assert.match(downloads[0].pathname, /%20%23/);
  assert.doesNotMatch(warnings.join(" "), /private signed-link detail/);
  assert.deepEqual(fs.readFileSync(path.join(root, "a #1")), bytes);
  assert.deepEqual(fs.readFileSync(path.join(root, "b #2")), bytes);
});

test("inconsistent sizes for one digest leave all pointers intact", async (t) => {
  const { root, pointer } = fixture(t);
  const one = pointer("a", "data");
  const two = pointer("b", "data", 8);
  const fetch = t.mock.method(global, "fetch", () => assert.fail("unexpected network request"));
  await assert.rejects(ensureLfsAssets(root), /conflicting sizes/i);
  assert.equal(fetch.mock.callCount(), 0);
  for (const p of [one, two]) assert.equal(fs.readFileSync(p.file, "utf8"), p.body);
});
