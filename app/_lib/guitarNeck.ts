// Fretboard theory for the Night Studio guitar. Pure data: no audio, storage, or network.

export const FRET_COUNT = 12;
export const STRING_COUNT = 6;

/** Standard tuning, low string to high string, as MIDI note numbers. */
export const STRING_MIDI = [40, 45, 50, 55, 59, 64] as const;

export const STRING_LABELS = ["E", "A", "D", "G", "B", "e"] as const;
export const STRING_SPOKEN = ["low E", "A", "D", "G", "B", "high E"] as const;

/** Guitar-friendly spellings: sharps for C and F, flats for E, A, and B. */
export const PITCH_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"] as const;

export const ROOTS = [
  { id: "C", pc: 0 },
  { id: "C#", pc: 1 },
  { id: "D", pc: 2 },
  { id: "Eb", pc: 3 },
  { id: "E", pc: 4 },
  { id: "F", pc: 5 },
  { id: "F#", pc: 6 },
  { id: "G", pc: 7 },
  { id: "Ab", pc: 8 },
  { id: "A", pc: 9 },
  { id: "Bb", pc: 10 },
  { id: "B", pc: 11 },
] as const;

export type RootId = (typeof ROOTS)[number]["id"];
export type ChordQuality = "major" | "minor";

export const STRUM_GAP_MS = 42;
export const GUITAR_EAR_XP = 5;
export const GUITAR_EAR_XP_VISITS = 8;

const ROOT_SET = new Set<string>(ROOTS.map((root) => root.id));

/** -1 rests, 0 is open, 1–12 is a fingered fret. Low E string first. */
const MAJOR_FRETS: Record<RootId, readonly number[]> = {
  C: [-1, 3, 2, 0, 1, 0],
  "C#": [-1, 4, 6, 6, 6, 4],
  D: [-1, -1, 0, 2, 3, 2],
  Eb: [-1, -1, 1, 3, 4, 3],
  E: [0, 2, 2, 1, 0, 0],
  F: [1, 3, 3, 2, 1, 1],
  "F#": [2, 4, 4, 3, 2, 2],
  G: [3, 2, 0, 0, 0, 3],
  Ab: [4, 6, 6, 5, 4, 4],
  A: [-1, 0, 2, 2, 2, 0],
  Bb: [-1, 1, 3, 3, 3, 1],
  B: [-1, 2, 4, 4, 4, 2],
};

const MINOR_FRETS: Record<RootId, readonly number[]> = {
  C: [-1, 3, 5, 5, 4, 3],
  "C#": [-1, 4, 6, 6, 5, 4],
  D: [-1, -1, 0, 2, 3, 1],
  Eb: [-1, -1, 1, 3, 4, 2],
  E: [0, 2, 2, 0, 0, 0],
  F: [1, 3, 3, 1, 1, 1],
  "F#": [2, 4, 4, 2, 2, 2],
  G: [3, 5, 5, 3, 3, 3],
  Ab: [4, 6, 6, 4, 4, 4],
  A: [-1, 0, 2, 2, 1, 0],
  Bb: [-1, 1, 3, 3, 2, 1],
  B: [-1, 2, 4, 4, 3, 2],
};

const MOOD_FEEL: Record<ChordQuality, string> = {
  major: "Bright, happy, and confident.",
  minor: "Sad, moody, and reflective.",
};

const MOOD_COPY: Record<string, { flavor: string; nova: string }> = {
  "C:major": {
    flavor: "Like opening the curtains on a sunny morning.",
    nova: "Pop songs land on C major when they want to feel like home.",
  },
  "C#:major": {
    flavor: "Like a sparkle just to the side of the spotlight.",
    nova: "Songs use C♯ major when they want to shine a step above C.",
  },
  "D:major": {
    flavor: "Like a skip down a bright street.",
    nova: "Campfire songs love D major because the open strings ring.",
  },
  "Eb:major": {
    flavor: "Like a warm choir filling a big room.",
    nova: "Soul songs and musicals use E♭ major for a golden, full sound.",
  },
  "E:major": {
    flavor: "Like sunlight sitting on the lowest open string.",
    nova: "Rock songs use E major when the guitar should sound big and sure.",
  },
  "F:major": {
    flavor: "Like a steady hand on your shoulder.",
    nova: "Ballads use F major when the chorus needs to feel strong and kind.",
  },
  "F#:major": {
    flavor: "Like a song that just stepped into a brighter key.",
    nova: "You'll hear F♯ major right after a chorus lifts up.",
  },
  "G:major": {
    flavor: "Like friends singing around a table.",
    nova: "Folk and country songs sit in G major so everyone can strum.",
  },
  "Ab:major": {
    flavor: "Like a soft spotlight on a quiet stage.",
    nova: "Piano ballads use A♭ major for warmth with a little shine.",
  },
  "A:major": {
    flavor: "Like a clear bell at the start of a parade.",
    nova: "Bright rock riffs often start in A major.",
  },
  "Bb:major": {
    flavor: "Like a brass band walking into the room.",
    nova: "Big choruses use B♭ major for a round, proud sound.",
  },
  "B:major": {
    flavor: "Like a crisp morning with the window open.",
    nova: "You'll hear B major when a melody wants to sparkle up high.",
  },
  "C:minor": {
    flavor: "Like rain on the window while you stay cozy inside.",
    nova: "Movie music uses C minor when a moment turns serious.",
  },
  "C#:minor": {
    flavor: "Like a story told almost in a whisper.",
    nova: "C♯ minor shows up in songs that feel deep and a little mysterious.",
  },
  "D:minor": {
    flavor: "Like a folk song about missing someone.",
    nova: "Sad verses often rest in D minor before the chorus brightens.",
  },
  "Eb:minor": {
    flavor: "Like a far-off storm you can watch from the porch.",
    nova: "Film scores use E♭ minor for a wide, moody sky.",
  },
  "E:minor": {
    flavor: "Like walking home when the sky is purple.",
    nova: "Rock ballads love E minor because the open strings sound thoughtful.",
  },
  "F:minor": {
    flavor: "Like a quiet feeling that sits heavy, then softens.",
    nova: "You'll hear F minor when a song wants sadness with weight.",
  },
  "F#:minor": {
    flavor: "Like headlights along a calm night road.",
    nova: "A lot of guitar songs live in F♯ minor for a moody drive.",
  },
  "G:minor": {
    flavor: "Like a story that has not found its happy ending yet.",
    nova: "G minor gives hip-hop and classical music a dramatic color.",
  },
  "Ab:minor": {
    flavor: "Like velvet curtains in a dim room.",
    nova: "A♭ minor makes music feel close, soft, and shadowy.",
  },
  "A:minor": {
    flavor: "Like an honest page in a diary.",
    nova: "A minor is a favorite for songs that are sad and still hopeful.",
  },
  "Bb:minor": {
    flavor: "Like a slow dance with the lights turned down.",
    nova: "R&B songs use B♭ minor for a smooth, reflective groove.",
  },
  "B:minor": {
    flavor: "Like looking up at a huge night sky.",
    nova: "B minor shows up when a melody wants wonder mixed with ache.",
  },
};

export function isRootId(value: string): value is RootId {
  return ROOT_SET.has(value);
}

export function pitchClass(midi: number): number {
  if (!Number.isInteger(midi)) throw new Error("Invalid MIDI note");
  return ((midi % 12) + 12) % 12;
}

export function midiAt(stringIndex: number, fret: number): number {
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex >= STRING_COUNT) {
    throw new Error("Invalid string");
  }
  if (!Number.isInteger(fret) || fret < 0 || fret > FRET_COUNT) throw new Error("Invalid fret");
  return STRING_MIDI[stringIndex] + fret;
}

export function noteLabel(midi: number): string {
  const octave = Math.floor(midi / 12) - 1;
  return PITCH_NAMES[pitchClass(midi)] + octave;
}

export function matchingPositions(target: number): { string: number; fret: number }[] {
  const pc = pitchClass(target);
  const found: { string: number; fret: number }[] = [];
  for (let string = 0; string < STRING_COUNT; string += 1) {
    for (let fret = 0; fret <= FRET_COUNT; fret += 1) {
      if (pitchClass(midiAt(string, fret)) === pc) found.push({ string, fret });
    }
  }
  return found;
}

export function playbackRate(fret: number): number {
  if (!Number.isInteger(fret) || fret < 0 || fret > FRET_COUNT) throw new Error("Invalid fret");
  return 2 ** (fret / 12);
}

export function chordFrets(root: string, quality: string): readonly number[] {
  if (!isRootId(root)) throw new Error("Unknown root");
  if (quality === "major") return MAJOR_FRETS[root];
  if (quality === "minor") return MINOR_FRETS[root];
  throw new Error("Unknown quality");
}

export function soundingStrings(frets: readonly number[]): number[] {
  const list: number[] = [];
  for (let i = 0; i < frets.length; i += 1) if (frets[i] >= 0) list.push(i);
  return list;
}

export function strumOrder(direction: "down" | "up", strings: readonly number[]): number[] {
  if (direction !== "down" && direction !== "up") throw new Error("Invalid strum");
  const unique = [...new Set(strings)].filter((value) => Number.isInteger(value) && value >= 0 && value < STRING_COUNT);
  unique.sort((a, b) => a - b);
  if (direction === "up") unique.reverse();
  return unique;
}

/** Strings newly touched when a finger moves from one string index to another. */
export function crossedStrings(from: number, to: number): number[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= STRING_COUNT || to >= STRING_COUNT) {
    throw new Error("Invalid string");
  }
  if (from === to) return [from];
  const step = to > from ? 1 : -1;
  const list: number[] = [];
  for (let i = from + step; step > 0 ? i <= to : i >= to; i += step) list.push(i);
  return list;
}

export function strumPath(hits: readonly number[]): number[] {
  if (hits.length === 0) return [];
  const played = crossedStrings(hits[0], hits[0]);
  for (let i = 1; i < hits.length; i += 1) played.push(...crossedStrings(hits[i - 1], hits[i]));
  return played;
}

export function barreSpan(frets: readonly number[]): { fret: number; from: number; to: number } | null {
  let min = 99;
  for (const fret of frets) if (fret > 0 && fret < min) min = fret;
  if (min === 99) return null;
  const at: number[] = [];
  for (let i = 0; i < frets.length; i += 1) if (frets[i] === min) at.push(i);
  if (at.length < 2) return null;
  const from = at[0];
  const to = at[at.length - 1];
  for (let i = from; i <= to; i += 1) if (frets[i] < min) return null;
  if (at.length < 3 && to - from < 3) return null;
  return { fret: min, from, to };
}

export function chordMood(root: string, quality: string): { name: string; feel: string; flavor: string; nova: string } {
  if (!isRootId(root) || (quality !== "major" && quality !== "minor")) throw new Error("Unknown chord");
  const copy = MOOD_COPY[root + ":" + quality];
  if (!copy) throw new Error("Missing mood");
  const rootInfo = ROOTS.find((item) => item.id === root);
  return {
    name: PITCH_NAMES[rootInfo?.pc ?? 0] + " " + quality,
    feel: MOOD_FEEL[quality],
    flavor: copy.flavor,
    nova: copy.nova,
  };
}

export type MysteryChord = { root: RootId; quality: ChordQuality; key: string; nextSeed: number };

export function mysteryAfter(seed: number, previousKey: string | null): MysteryChord {
  let state = seed >>> 0;
  const mix = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state >>> 16;
  };
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const root = ROOTS[mix() % ROOTS.length].id;
    const quality: ChordQuality = (mix() & 1) === 0 ? "major" : "minor";
    const key = root + ":" + quality;
    if (key !== previousKey) return { root, quality, key, nextSeed: state };
  }
  const root = ROOTS[state % ROOTS.length].id;
  const quality: ChordQuality = "major";
  return { root, quality, key: root + ":" + quality, nextSeed: state };
}

/**
 * Guest Island XP only. A signed-in id would make the existing helper write
 * profile XP on the server, and this screen must not do that.
 */
export function earReward(ownerId: string | null, correct: boolean, awardedThisVisit: number): number {
  if (!correct || ownerId) return 0;
  if (!Number.isInteger(awardedThisVisit) || awardedThisVisit < 0) return 0;
  if (awardedThisVisit >= GUITAR_EAR_XP_VISITS) return 0;
  return GUITAR_EAR_XP;
}
