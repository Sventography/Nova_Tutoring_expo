/** An isolated preview demonstration. These records are not Nova XP, coins or entitlements. */
export type CreativeSubject = "music" | "painting" | "writing";
export type CreativePlace = CreativeSubject | "science";
export type CreativeProgress = {
  checkpoints: Record<CreativeSubject, boolean>;
  discoveries: CreativePlace[];
};

export const SUBJECTS: CreativeSubject[] = ["music", "painting", "writing"];
export const PLACES: CreativePlace[] = [...SUBJECTS, "science"];

export const DISTRICT_INFO: Record<CreativePlace, {
  name: string; studio: string; verb: string; color: string; icon: string;
  checkpoint: string; addition: string; keepsake: string;
}> = {
  music: {
    name: "Resonance Grove", studio: "Guitar Studio", verb: "Play a chord", color: "#e6bc75", icon: "♪",
    checkpoint: "Play, then keep a practice checkpoint.", addition: "A giant guitar and a little stage",
    keepsake: "Resonance pick",
  },
  painting: {
    name: "Pigment Cove", studio: "Painting Studio", verb: "Make a painting", color: "#e6a4b4", icon: "◈",
    checkpoint: "Paint or pour, then dry a piece for your gallery.", addition: "A giant easel and an open-air gallery",
    keepsake: "Pigment prism",
  },
  writing: {
    name: "Storybrook", studio: "Writing Cottage", verb: "Write a scene", color: "#b7acf4", icon: "✎",
    checkpoint: "Keep a short piece of writing in your collection.", addition: "A writing cottage and a story garden",
    keepsake: "Storybrook quill",
  },
  science: {
    name: "Starlight Point", studio: "Orbit Lab", verb: "Try an orbit", color: "#7dd3c7", icon: "✧",
    checkpoint: "Move a planet closer and farther from its star.", addition: "An observatory to explore from the start",
    keepsake: "Starlight lens",
  },
};

export function freshCreativeProgress(): CreativeProgress {
  return { checkpoints: { music: false, painting: false, writing: false }, discoveries: [] };
}

export function completeCreativeCheckpoint(progress: CreativeProgress, subject: CreativeSubject): CreativeProgress {
  if (!SUBJECTS.includes(subject) || progress.checkpoints[subject]) return progress;
  return { ...progress, checkpoints: { ...progress.checkpoints, [subject]: true } };
}

export function discoverCreativePlace(progress: CreativeProgress, place: CreativePlace): CreativeProgress {
  if (!PLACES.includes(place) || progress.discoveries.includes(place)) return progress;
  return { ...progress, discoveries: [...progress.discoveries, place] };
}

export function nextCreativeCheckpoint(progress: CreativeProgress): CreativeSubject | null {
  return SUBJECTS.find((subject) => !progress.checkpoints[subject]) ?? null;
}

export type CreativeStory = {
  id: string; title: string; body: string;
  presentation?: "prose" | "poem" | "letter";
  originalBody?: string;
};

export function createCreativeStory(title: string, body: string, id: string, extra?: Pick<CreativeStory, "presentation" | "originalBody">): CreativeStory | null {
  const text = body.trim().slice(0, 4000);
  if (text.length < 20) return null;
  const presentation = ["prose", "poem", "letter"].includes(extra?.presentation ?? "") ? extra?.presentation : undefined;
  const originalBody = typeof extra?.originalBody === "string" ? extra.originalBody.slice(0, 4000) : undefined;
  return { id, title: title.trim().slice(0, 80) || "A little beginning", body: text, ...(presentation ? { presentation } : {}), ...(originalBody ? { originalBody } : {}) };
}

/** Upsert a bounded gallery, so repeated Save callbacks do not duplicate a creation. */
export function keepCreation<T extends { id: string }>(items: readonly T[], item: T, limit = 8): T[] {
  const cap = Number.isFinite(limit) ? Math.max(1, Math.min(12, Math.floor(limit))) : 8;
  return [item, ...items.filter((previous) => previous.id !== item.id)].slice(0, cap);
}
