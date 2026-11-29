// Materialize Git LFS pointer files so `expo export -p web` can read images.
// Vercel leaves pointers in place unless the project's Git LFS setting is on.
"use strict";

const fs = require("node:fs");
const path = require("node:path");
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
    let fd;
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
    } catch {
      if (fd) try { fs.closeSync(fd); } catch {}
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
    const body = await res.text();
    throw new Error(`Git LFS batch download failed (${res.status}): ${body.slice(0, 300)}`);
  }
  const payload = await res.json();
  const byOid = new Map();
  for (const object of payload.objects || []) {
    const href = object?.actions?.download?.href;
    if (object.oid && href) byOid.set(object.oid, href);
    if (object.error) {
      throw new Error(`Git LFS object ${object.oid}: ${object.error.message || "download error"}`);
    }
  }
  return byOid;
}

async function writeObject(file, url, expectedSize) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download ${file}: HTTP ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  if (expectedSize && buffer.length !== expectedSize) {
    throw new Error(`Size mismatch for ${file}: expected ${expectedSize}, got ${buffer.length}`);
  }
  if (buffer.length < 80 && /^\s*version https:\/\/git-lfs\.github\.com/i.test(buffer.toString("utf8"))) {
    throw new Error(`Download for ${file} was still a Git LFS pointer`);
  }
  fs.writeFileSync(file, buffer);
}

async function downloadPointers(root, pointers) {
  const repo = gitHubRepo();
  const sha = process.env.VERCEL_GIT_COMMIT_SHA || "";
  const chunkSize = 50;
  for (let i = 0; i < pointers.length; i += chunkSize) {
    const chunk = pointers.slice(i, i + chunkSize);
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
          ? `https://media.githubusercontent.com/media/${repo}/${sha}/${path.relative(root, item.file).replaceAll("\\", "/")}`
          : null);
      if (!href) throw new Error(`No download URL for ${item.file} (${item.oid})`);
      await writeObject(item.file, href, item.size);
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
  console.log(`[ensure-lfs-assets] Downloaded ${pointers.length} Git LFS objects from GitHub`);
  return { materialized: pointers.length, method: "github-lfs" };
}

if (require.main === module) {
  ensureLfsAssets().catch((error) => {
    console.error("[ensure-lfs-assets]", error.message || error);
    process.exitCode = 1;
  });
}

module.exports = { ensureLfsAssets, walk };
