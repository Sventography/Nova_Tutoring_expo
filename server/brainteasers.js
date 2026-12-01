const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const router = express.Router();

const localAnswers = new Map([
  ["What gets wetter the more it dries?", ["a towel", "towel"]],
  ["Forward I am heavy, backward I am not. What am I?", ["ton", "a ton"]],
  ["I have keys but open no locks. What am I?", ["piano", "a piano", "keyboard", "a keyboard"]],
  ["I speak without a mouth and hear without ears. What am I?", ["echo", "an echo"]],
  ["Taken from a mine, trapped in wood, used by all. What am I?", ["pencil lead", "graphite"]],
]);

// ---------- simple per-IP rate limit ----------
const RATE = { windowMs: 60_000, max: 30 }; // 30 requests / minute / IP
const hits = new Map(); // ip -> [timestamps]
function rateLimit(req, res, next) {
  const ip = req.headers["x-forwarded-for"]?.toString().split(",")[0].trim() || req.socket.remoteAddress || "ip";
  const now = Date.now();
  const wStart = now - RATE.windowMs;
  const arr = (hits.get(ip) || []).filter(t => t > wStart);
  arr.push(now);
  hits.set(ip, arr);
  if (arr.length > RATE.max) return res.status(429).json({ error: "Too many requests, slow down." });
  next();
}
router.use(rateLimit);

// ---------- file cache helpers ----------
const mem = { byDate: new Map(), byId: new Map() };
const cacheDir = path.join(process.cwd(), ".cache");
const f = (dateStr) => path.join(cacheDir, `brainteasers-${dateStr}.json`);

function hashId(s) {
  return crypto.createHash("sha1").update(String(s)).digest("hex").slice(0, 16);
}

function loadFromDisk(dateStr) {
  try {
    const p = f(dateStr);
    if (fs.existsSync(p)) {
      const j = JSON.parse(fs.readFileSync(p, "utf8"));
      if (Array.isArray(j)) {
        mem.byDate.set(dateStr, j);
        j.forEach(t => mem.byId.set(t.id, { ...t, date: dateStr }));
        return j;
      }
    }
  } catch {
    // Fall back to the bundled local teasers on an unreadable cache.
  }
  return null;
}

function saveToDisk(dateStr, items) {
  try {
    fs.writeFileSync(f(dateStr), JSON.stringify(items, null, 2));
  } catch {
    // Read-only hosting still serves the in-memory daily puzzles.
  }
}

async function generateTeasersForDate(dateStr) {
  if (mem.byDate.has(dateStr)) return mem.byDate.get(dateStr);
  const disk = loadFromDisk(dateStr);
  if (disk) return disk;

  const teasers = Array.from(localAnswers.keys(), prompt => ({prompt}));

  const withIds = teasers.map(t => {
    const id = hashId(`${dateStr}:${t.prompt}`);
    return { id, prompt: String(t.prompt || "").trim() };
  });

  mem.byDate.set(dateStr, withIds);
  withIds.forEach(t => mem.byId.set(t.id, { ...t, date: dateStr }));
  saveToDisk(dateStr, withIds);
  return withIds;
}

// GET /api/brainteasers?date=YYYY-MM-DD
router.get("/brainteasers", async (req, res) => {
  try {
    const date = String(req.query.date || "").trim() || new Date().toISOString().slice(0,10);
    const teasers = await generateTeasersForDate(date);
    res.json({ teasers });
  } catch (e) {
    res.status(500).json({ error: e?.message || "Failed to fetch teasers" });
  }
});

// POST /api/brainteasers/check { id, answer }
router.post("/brainteasers/check", express.json(), async (req, res) => {
  try {
    const { id, answer } = req.body || {};
    if (!id || typeof answer !== "string")
      return res.status(400).json({ error: "id and answer required" });

    const item = mem.byId.get(String(id));
    if (!item) return res.status(404).json({ error: "Unknown teaser id" });

    const answers = localAnswers.get(item.prompt);
    const correct = Boolean(answers?.includes(answer.trim().toLowerCase()));
    res.json({ correct, award: correct ? 5 : 0 });
  } catch (e) {
    res.status(500).json({ error: e?.message || "Check failed" });
  }
});

module.exports = router;
