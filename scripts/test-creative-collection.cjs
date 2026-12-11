const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
function loader(mocks = {}) {
  const cache = new Map();
  function load(filename) {
    if (cache.has(filename)) return cache.get(filename).exports;
    const mod = { exports: {} }; cache.set(filename, mod);
    const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
    const localRequire = (name) => Object.hasOwn(mocks, name) ? mocks[name] : name.startsWith(".") ? load(path.resolve(path.dirname(filename), name) + ".ts") : require(name);
    new Function("module", "exports", "require", compiled)(mod, mod.exports, localRequire);
    return mod.exports;
  }
  return (file) => load(path.join(root, file));
}
const load = loader();
const c = load("features/creativeIsland/collection.ts");
const p = load("features/creativeIsland/paint.ts");
const e = load("features/creativeIsland/creationExport.ts");
const check = (name, fn) => Promise.resolve().then(fn).then(() => console.log("PASS " + name));
const story = (id, body = "The rain crossed the water and left a silver path behind.") => ({ id, title: "Story " + id, body, presentation: "poem", originalBody: "Private first draft kept separately." });

(async () => {
  const values = new Map(); let fail = false;
  const storage = {
    getItem: async (key) => values.get(key) ?? null,
    setItem: async (key, value) => { if (fail) throw Error("Quota reached"); values.set(key, value); },
    removeItem: async (key) => { if (fail) throw Error("Storage blocked"); values.delete(key); },
  };
  const key = c.collectionKey("owner-A");
  const a = c.createCollectionRepository(storage, key);
  await check("owner, guest and standalone collections use different keys", () => {
    const keys = [key, c.collectionKey("owner-B"), c.collectionKey(null), c.collectionKey(null, true), c.collectionKey("guest"), c.collectionKey("../guest")];
    assert.equal(new Set(keys).size, keys.length);
    assert(keys.every((value) => value.startsWith("@nova/creative-island-prototype/v2/")));
  });
  await check("saving waits for hydration; opening an empty collection writes nothing", async () => {
    await assert.rejects(a.update((data) => c.putStory(data, story("early"))), /Wait/);
    assert.equal((await a.load()).stories.length, 0);
    assert.equal(values.size, 0);
  });
  await check("concurrent saves retain both creations and survive a fresh repository", async () => {
    await Promise.all([a.update((data) => c.putStory(data, story("one"))), a.update((data) => c.putStory(data, story("two")))]);
    const reopened = await c.createCollectionRepository(storage, key).load();
    assert.deepEqual(reopened.stories.map((item) => item.id), ["two", "one"]);
    assert.equal(reopened.progress.checkpoints.writing, true);
    assert.equal(reopened.stories[0].originalBody, story("two").originalBody);
  });
  await check("failed save/reset cannot publish false success or erase prior work; retry works", async () => {
    const before = values.get(key); fail = true;
    await assert.rejects(a.update((data) => c.putStory(data, story("failed"))), /Quota/);
    await assert.rejects(a.reset(), /blocked/);
    assert.equal(values.get(key), before); fail = false;
    const saved = await a.update((data) => c.putStory(data, story("retry")));
    assert(saved.stories.some((item) => item.id === "one"));
    assert(!saved.stories.some((item) => item.id === "failed"));
  });
  await check("full collection refuses a ninth creation without silently dropping the oldest", async () => {
    for (let i = 3; i < 8; i++) await a.update((data) => c.putStory(data, story(String(i))));
    const before = values.get(key);
    await assert.rejects(a.update((data) => c.putStory(data, story("ninth"))), /eight/);
    assert.equal(values.get(key), before);
    const updated = await a.update((data) => c.putStory(data, { ...story("one"), title: "Revised same piece" }));
    assert.equal(updated.stories.length, 8); assert.equal(updated.stories[0].title, "Revised same piece");
  });
  await check("corrupt or unknown collection versions remain untouched; reset targets only that owner", async () => {
    const bKey = c.collectionKey("owner-B"); values.set(bKey, '{"version":99}');
    const b = c.createCollectionRepository(storage, bKey);
    await assert.rejects(b.load(), /unsupported/);
    assert.equal(values.get(bKey), '{"version":99}');
    await assert.rejects(b.update((data) => c.putStory(data, story("bad"))), /Wait/);
    await b.reset(); assert.equal(values.has(bKey), false); assert(values.has(key));
    assert.throws(() => c.decodeCollection("{"), /not been replaced/);
    assert.throws(() => c.decodeCollection("x".repeat(c.MAX_COLLECTION_BYTES)), /too large/);
    for (const oversized of [{ title: "x".repeat(81) }, { body: "x".repeat(4001) }, { originalBody: "x".repeat(4001) }]) {
      const raw = JSON.stringify({ ...c.emptyCollection(), stories: [{ ...story("oversized"), ...oversized }] });
      values.set(bKey, raw);
      const recovery = c.createCollectionRepository(storage, bKey);
      await assert.rejects(recovery.load(), /could not be read/);
      await assert.rejects(recovery.update((data) => ({ ...data, progress: { ...data.progress, discoveries: ["science"] } })), /Wait/);
      assert.equal(values.get(bKey), raw, "Hydration must not truncate or overwrite stored writing");
    }
  });
  await check("painting persistence round-trip retains base, brush marks and deposited pigment", () => {
    let paint = p.emptyPainting(); paint.background = "#123456";
    paint = p.startStroke(paint, { x: .1, y: .2 }, "#abcdef", .04, "stroke");
    paint = p.extendStroke(paint, { x: .8, y: .7 });
    paint = p.pourPaint(paint, { x: .4, y: .5 }, "Lagoon", "cup");
    const artwork = { ...paint, id: "canvas-1", title: "A saved canvas", createdAt: "2026-12-10T23:00:00.000Z" };
    const restored = c.decodeCollection(JSON.stringify(c.putArtwork(c.emptyCollection(), artwork)));
    assert.equal(restored.artworks[0].background, "#123456");
    assert(restored.artworks[0].strokes.length && restored.artworks[0].blobs.length);
  });
  await check("print/share payload contains only selected creation and never executable user markup", () => {
    const selected = { ...story("export"), title: '<img src=x onerror="alert(1)"> & Title', body: '<script>alert("no")</script>\nA second line for the selected story.' };
    const html = e.creationPrintDocument({ kind: "writing", value: selected });
    assert(html.includes("&lt;script&gt;")); assert(!html.includes("<script>"));
    assert(!html.includes(selected.originalBody)); assert(!html.includes("Story one"));
    assert(html.includes('class="poem"')); assert(html.includes("white-space:pre-wrap"));
    assert(!e.creationFilename('../title<script>\\abc').includes("/"));
    assert.equal(e.storyPlainText(selected), selected.title + "\n\n" + selected.body);
  });
  await check("native PDF export passes exact selected document; unavailable share never claims success", async () => {
    const calls = []; let available = true;
    const nativeLoad = loader({ "react-native": { Platform: { OS: "ios" } }, "expo-print": {
      printToFileAsync: async (options) => { calls.push(["pdf", options]); return { uri: "file:///preview.pdf" }; },
      printAsync: async (options) => { calls.push(["print", options]); },
    }, "expo-sharing": { isAvailableAsync: async () => available, shareAsync: async (...args) => { calls.push(["share", ...args]); } } });
    const native = nativeLoad("components/creativeIsland/exportCreation.ts");
    const selected = { kind: "writing", value: story("only-this") };
    await native.exportCreation(selected, "save");
    assert.equal(calls[0][1].html, e.creationPrintDocument(selected)); assert.equal(calls[1][1], "file:///preview.pdf");
    await native.exportCreation(selected, "print"); assert.equal(calls[2][1].html, e.creationPrintDocument(selected));
    available = false; await assert.rejects(native.exportCreation(selected, "share"), /cannot open/);
    assert.equal(calls.length, 3);
  });
  console.log("Creative collection and export lifecycle: all checks passed.");
})().catch((error) => { console.error(error); process.exitCode = 1; });
