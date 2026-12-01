// Materialize Git LFS pointer files so `expo export -p web` can read images.
// Vercel leaves pointers in place unless the project's Git LFS setting is on.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { spawnSync } = require("node:child_process");

const POINTER_RE =
  /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:([a-f0-9]{64})\nsize (\d+)\n?$/;
const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "backups",
  ".expo",
]);

function walk(dir, found) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return found;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walk(full, found);
      continue;
    }
    if (!entry.isFile()) continue;
    try {
      const stat = fs.statSync(full);
      if (stat.size > 300 || stat.size < 80) continue;
      const text = fs.readFileSync(full, "utf8");
      const match = POINTER_RE.exec(text.replace(/\r\n/g, "\n"));
      if (match) {
        found.push({
          file: full,
          oid: match[1],
          size: Number(match[2]),
        });
      }
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }
  return found;
}

function gitHubRepo() {
  const owner = process.env.VERCEL_GIT_REPO_OWNER;
  const slug = process.env.VERCEL_GIT_REPO_SLUG;
  if (owner && slug) return `${owner}/${slug}`;
  const remote = spawnSync("git", ["remote", "get-url", "origin"], {
    encoding: "utf8",
  });
  if (remote.status === 0) {
    const match = remote.stdout.trim().match(/github\.com[/:]([^/]+)\/([^/.]+)(?:\.git)?$/i);
    if (match) return `${match[1]}/${match[2]}`;
  }
  return "Sventography/Nova_Tutoring_expo";
}

async function downloadBatch(repo, pointers) {
  const res = await fetch(`https://github.com/${repo}.git/info/lfs/objects/batch`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.git-lfs+json",
      "Content-Type": "application/vnd.git-lfs+json",
    },
    body: JSON.stringify({
      operation: "download",
      transfers: ["basic"],
      objects: pointers.map((item) => ({ oid: item.oid, size: item.size })),
    }),
  });
  if (!res.ok) {
    throw new Error(`Git LFS batch download failed (HTTP ${res.status})`);
  }
  let payload;
  try {
    payload = await res.json();
  } catch {
    throw new Error("Invalid Git LFS batch response");
  }
  const byOid = new Map();
  for (const object of payload.objects || []) {
    const href = object?.actions?.download?.href;
    if (object.oid && href) byOid.set(object.oid, href);
    if (object.error) {
      throw new Error("Git LFS batch reported an unavailable object");
    }
  }
  return byOid;
}

async function writeObject({ files, size, oid }, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download ${oid}: HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length !== size) {
    throw new Error(`Size mismatch for ${oid}: expected ${size}, got ${buffer.length}`);
  }
  if (createHash("sha256").update(buffer).digest("hex") !== oid) {
    throw new Error(`SHA-256 mismatch for Git LFS object ${oid}`);
  }
  for (const file of files) {
    const temporary = path.join(path.dirname(file), `.nova-lfs-${randomUUID()}.tmp`);
    try {
      fs.writeFileSync(temporary, buffer, { flag: "wx", mode: fs.statSync(file).mode });
      fs.renameSync(temporary, file);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
}

async function downloadPointers(root, pointers) {
  const repo = gitHubRepo();
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  const chunkSize = 50;
  const byDigest = new Map();
  for (const { file, oid, size } of pointers) {
    const group = byDigest.get(oid);
    if (!group) byDigest.set(oid, { oid, size, files: [file] });
    else if (group.size === size) group.files.push(file);
    else throw new Error(`Conflicting sizes for Git LFS object ${oid}`);
  }
  const objects = [...byDigest.values()];
  for (let i = 0; i < objects.length; i += chunkSize) {
    const chunk = objects.slice(i, i + chunkSize);
    let byOid;
    try {
      byOid = await downloadBatch(repo, chunk);
    } catch (error) {
      byOid = new Map();
      if (!sha) throw error;
      console.warn("[ensure-lfs-assets] batch API failed, trying media.githubusercontent.com:", error.message);
    }
    for (const item of chunk) {
      const href =
        byOid.get(item.oid) ||
        (sha
          ? `https://media.githubusercontent.com/media/${repo}/${sha}/${path.relative(root, item.files[0]).split(path.sep).map(encodeURIComponent).join("/")}`
          : null);
      if (!href) throw new Error(`No download URL for Git LFS object ${item.oid}`);
      await writeObject(item, href);
    }
  }
}

function tryGitLfsPull(root) {
  const lfs = spawnSync("git", ["lfs", "version"], { encoding: "utf8" });
  if (lfs.status !== 0) return false;
  const pull = spawnSync("git", ["lfs", "pull"], {
    cwd: root,
    encoding: "utf8",
    stdio: "inherit",
  });
  return pull.status === 0;
}

async function ensureLfsAssets(root = path.resolve(__dirname, "..")) {
  let pointers = walk(root, []);
  if (pointers.length === 0) return { materialized: 0, method: "none" };
  console.log(`[ensure-lfs-assets] Found ${pointers.length} Git LFS pointer files`);
  if (tryGitLfsPull(root)) {
    pointers = walk(root, []);
    if (pointers.length === 0) {
      console.log("[ensure-lfs-assets] Materialized assets with git lfs pull");
      return { materialized: 0, method: "git-lfs-pull" };
    }
    console.warn(`[ensure-lfs-assets] git lfs pull left ${pointers.length} pointers; downloading from GitHub`);
  }
  await downloadPointers(root, pointers);
  const leftover = walk(root, []);
  if (leftover.length) {
    throw new Error(`Still have Git LFS pointers after download: ${leftover.slice(0, 5).map((p) => path.relative(root, p.file)).join(", ")}`);
  }
  console.log(`[ensure-lfs-assets] Materialized ${pointers.length} Git LFS pointer files from GitHub`);
  return { materialized: pointers.length, method: "github-lfs" };
}

if (require.main === module) {
  ensureLfsAssets().catch((error) => {
    console.error("[ensure-lfs-assets]", error.message || error);
    process.exitCode = 1;
  });
}

module.exports = { ensureLfsAssets, walk };
