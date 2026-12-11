import { restorePaintArtwork, type PaintArtwork } from "./paint";
import { createCreativeStory, freshCreativeProgress, PLACES, SUBJECTS, type CreativeProgress, type CreativeStory } from "./progress";

export const COLLECTION_LIMIT = 8;
export const MAX_COLLECTION_BYTES = 3_000_000;
const PREFIX = "@nova/creative-island-prototype/v2/";
export type CreativeCollection = { version: 2; progress: CreativeProgress; artworks: PaintArtwork[]; stories: CreativeStory[] };
export type CollectionStorage = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void>; removeItem(key: string): Promise<void> };
export function collectionKey(owner: string | null, standalone = false): string {
  return PREFIX + (standalone ? "standalone" : owner ? "account/" + encodeURIComponent(owner) : "guest");
}
export function emptyCollection(): CreativeCollection {
  return { version: 2, progress: freshCreativeProgress(), artworks: [], stories: [] };
}
function record(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }

export function restoreStory(value: unknown): CreativeStory | null {
  if (!record(value) || typeof value.id !== "string" || !value.id || value.id.length > 120 || typeof value.title !== "string" || value.title.length > 80 || typeof value.body !== "string" || value.body.length > 4000) return null;
  if (value.originalBody !== undefined && (typeof value.originalBody !== "string" || value.originalBody.length > 4000)) return null;
  if (value.presentation !== undefined && !["prose", "poem", "letter"].includes(value.presentation as string)) return null;
  return createCreativeStory(value.title, value.body, value.id, {
    presentation: value.presentation as CreativeStory["presentation"],
    originalBody: typeof value.originalBody === "string" ? value.originalBody : undefined,
  });
}

/** Only this prototype's documented schema is accepted; malformed data is never overwritten automatically. */
export function decodeCollection(raw: string | null): CreativeCollection {
  if (raw === null) return emptyCollection();
  if (raw.length * 2 > MAX_COLLECTION_BYTES) throw Error("This saved preview is too large to open safely. Exported copies are unaffected.");
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw Error("This saved preview could not be read. It has not been replaced."); }
  if (!record(value) || value.version !== 2 || !Array.isArray(value.artworks) || !Array.isArray(value.stories) || value.artworks.length > COLLECTION_LIMIT || value.stories.length > COLLECTION_LIMIT || !record(value.progress)) throw Error("This saved preview has an unsupported format. It has not been replaced.");
  const progress = freshCreativeProgress();
  const checkpoints = value.progress.checkpoints;
  if (!record(checkpoints) || !Array.isArray(value.progress.discoveries)) throw Error("The saved preview progress could not be read.");
  for (const subject of SUBJECTS) progress.checkpoints[subject] = checkpoints[subject] === true;
  progress.discoveries = PLACES.filter((place) => (value.progress as Record<string, unknown>).discoveries instanceof Array && (value.progress as { discoveries: unknown[] }).discoveries.includes(place));
  const artworks = value.artworks.map(restorePaintArtwork);
  const stories = value.stories.map(restoreStory);
  if (artworks.some((art) => !art) || stories.some((story) => !story)) throw Error("A saved creation could not be read. Your saved preview has not been replaced.");
  if (new Set(artworks.map((art) => art!.id)).size !== artworks.length || new Set(stories.map((story) => story!.id)).size !== stories.length) throw Error("The saved preview contains duplicate creations.");
  return { version: 2, progress, artworks: artworks as PaintArtwork[], stories: stories as CreativeStory[] };
}

function put<T extends { id: string }>(items: T[], item: T): T[] {
  if (!items.some((old) => old.id === item.id) && items.length >= COLLECTION_LIMIT) throw Error("Your collection has eight pieces. Save a copy and remove one before adding another. Your current work is still here.");
  return [item, ...items.filter((old) => old.id !== item.id)];
}
export function putArtwork(collection: CreativeCollection, artwork: PaintArtwork): CreativeCollection {
  const safe = restorePaintArtwork(artwork);
  if (!safe) throw Error("This painting could not be saved. Your canvas is still here.");
  return { ...collection, artworks: put(collection.artworks, safe), progress: { ...collection.progress, checkpoints: { ...collection.progress.checkpoints, painting: true } } };
}
export function putStory(collection: CreativeCollection, story: CreativeStory): CreativeCollection {
  const safe = restoreStory(story);
  if (!safe) throw Error("Write at least 20 characters before saving this piece.");
  return { ...collection, stories: put(collection.stories, safe), progress: { ...collection.progress, checkpoints: { ...collection.progress.checkpoints, writing: true } } };
}

/** One queue per mounted owner: failed writes do not publish optimistic state or poison later retries. */
export function createCollectionRepository(storage: CollectionStorage, key: string) {
  if (!key.startsWith(PREFIX)) throw Error("Unexpected preview storage key.");
  let current = emptyCollection();
  let ready = false;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(operation: () => Promise<T>): Promise<T> => {
    const next = queue.catch(() => undefined).then(operation);
    queue = next;
    return next;
  };
  return {
    load: () => serial(async () => { current = decodeCollection(await storage.getItem(key)); ready = true; return current; }),
    update: (change: (value: CreativeCollection) => CreativeCollection) => serial(async () => {
      if (!ready) throw Error("Wait for your saved collection to open before saving.");
      const proposed = change(current);
      if (proposed === current) return current;
      const json = JSON.stringify(proposed);
      if (json.length * 2 > MAX_COLLECTION_BYTES) throw Error("This device's preview collection is full. Export and remove a piece, then try saving again.");
      const clean = decodeCollection(json);
      await storage.setItem(key, JSON.stringify(clean));
      current = clean;
      return current;
    }),
    reset: () => serial(async () => { await storage.removeItem(key); current = emptyCollection(); ready = true; return current; }),
  };
}
