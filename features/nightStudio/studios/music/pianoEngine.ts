/** Piano teaching engine: scales, chords, inversions, staff positions, ear and rhythm scoring. */

export type PianoScaleId = "major" | "natural-minor" | "harmonic-minor" | "pentatonic" | "blues";
export type PianoChordId = "major" | "minor" | "seventh" | "sus" | "add9";
export type ClefId = "treble" | "bass";
export type IntervalQuality = "unison" | "m2" | "M2" | "m3" | "M3" | "P4" | "P5" | "m6" | "M6" | "m7" | "M7" | "P8";

export type StaffNote = {
  midi: number;
  name: string;
  clef: ClefId;
  /** Diatonic steps from the bottom staff line. 0 = first line, 1 = first space, etc. */
  staffStep: number;
  ledger: boolean;
};

export type RhythmScore = {
  hits: number;
  misses: number;
  accuracyPct: number;
  averageErrorMs: number;
  grade: "perfect" | "steady" | "rushing" | "dragging" | "off";
};

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;
const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;

export const PIANO_LOW_MIDI = 48; // C3
export const PIANO_HIGH_MIDI = 84; // C6

export const SCALE_STEPS: Record<PianoScaleId, readonly number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11, 12],
  "natural-minor": [0, 2, 3, 5, 7, 8, 10, 12],
  "harmonic-minor": [0, 2, 3, 5, 7, 8, 11, 12],
  pentatonic: [0, 2, 4, 7, 9, 12],
  blues: [0, 3, 5, 6, 7, 10, 12],
};

export const CHORD_STEPS: Record<PianoChordId, readonly number[]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  seventh: [0, 4, 7, 10],
  sus: [0, 5, 7],
  add9: [0, 4, 7, 14],
};

export const INTERVALS: ReadonlyArray<{ id: IntervalQuality; semitones: number; label: string }> = [
  { id: "unison", semitones: 0, label: "Unison" },
  { id: "m2", semitones: 1, label: "Minor 2nd" },
  { id: "M2", semitones: 2, label: "Major 2nd" },
  { id: "m3", semitones: 3, label: "Minor 3rd" },
  { id: "M3", semitones: 4, label: "Major 3rd" },
  { id: "P4", semitones: 5, label: "Perfect 4th" },
  { id: "P5", semitones: 7, label: "Perfect 5th" },
  { id: "m6", semitones: 8, label: "Minor 6th" },
  { id: "M6", semitones: 9, label: "Major 6th" },
  { id: "m7", semitones: 10, label: "Minor 7th" },
  { id: "M7", semitones: 11, label: "Major 7th" },
  { id: "P8", semitones: 12, label: "Octave" },
];

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function noteName(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return NOTE_NAMES[pc] + octave;
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

export function pianoKeys(lowMidi = PIANO_LOW_MIDI, highMidi = PIANO_HIGH_MIDI): number[] {
  const keys: number[] = [];
  for (let midi = lowMidi; midi <= highMidi; midi++) keys.push(midi);
  return keys;
}

export function shiftOctave(midi: number, octaves: number, low = PIANO_LOW_MIDI, high = PIANO_HIGH_MIDI): number {
  const next = midi + octaves * 12;
  if (next < low) return next + 12;
  if (next > high) return next - 12;
  return next;
}

export function scaleNotes(rootMidi: number, scale: PianoScaleId): number[] {
  return SCALE_STEPS[scale].map((step) => rootMidi + step);
}

export function chordNotes(rootMidi: number, chord: PianoChordId, inversion = 0): number[] {
  const tones = CHORD_STEPS[chord].map((step) => rootMidi + step);
  const count = tones.length;
  const turns = ((inversion % count) + count) % count;
  const rotated = [...tones.slice(turns), ...tones.slice(0, turns).map((midi) => midi + 12)];
  return rotated;
}

export function invertChord(notes: readonly number[], inversion: number): number[] {
  if (!notes.length) return [];
  const sorted = [...notes].sort((a, b) => a - b);
  const turns = ((inversion % sorted.length) + sorted.length) % sorted.length;
  const next = [...sorted];
  for (let i = 0; i < turns; i++) {
    const moved = next.shift();
    if (moved != null) next.push(moved + 12);
  }
  return next;
}

export function intervalHighlights(rootMidi: number, chord: PianoChordId): Array<{ midi: number; interval: string }> {
  const labels = ["R", "3rd", "5th", "7th/9th"];
  if (chord === "sus") labels[1] = "4th";
  if (chord === "add9") labels[3] = "9th";
  if (chord === "seventh") labels[3] = "7th";
  return CHORD_STEPS[chord].map((step, index) => ({
    midi: rootMidi + step,
    interval: labels[index] ?? String(step),
  }));
}

function letterIndex(midi: number): number {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12];
  const letter = name[0] as (typeof LETTERS)[number];
  return LETTERS.indexOf(letter);
}

function diatonicIndex(midi: number): number {
  const octave = Math.floor(midi / 12) - 1;
  return octave * 7 + letterIndex(midi);
}

/** Bottom line: treble E4 (MIDI 64), bass G2 (MIDI 43). */
export function staffPosition(midi: number, clef: ClefId): StaffNote {
  const bottomMidi = clef === "treble" ? 64 : 43;
  const staffStep = diatonicIndex(midi) - diatonicIndex(bottomMidi);
  return {
    midi,
    name: noteName(midi),
    clef,
    staffStep,
    ledger: staffStep <= -2 || staffStep >= 10,
  };
}

export function sightReadingPool(clef: ClefId): number[] {
  if (clef === "treble") return [60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79];
  return [43, 45, 47, 48, 50, 52, 53, 55, 57, 59, 60];
}

export function nextSightNote(clef: ClefId, previous: number | null, seed: number): number {
  const pool = sightReadingPool(clef);
  let state = seed >>> 0;
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  let midi = pool[state % pool.length];
  if (previous != null && pool.length > 1 && midi === previous) {
    midi = pool[(state + 3) % pool.length];
  }
  return midi;
}

export function sightReadingStaffLabel(revealed: boolean, midi: number): string | null {
  return revealed ? noteName(midi) : null;
}

export function scoreSightTap(targetMidi: number, tappedMidi: number, streak: number): {
  correct: boolean;
  points: number;
  nextStreak: number;
} {
  const correct = targetMidi === tappedMidi;
  if (!correct) return { correct: false, points: 0, nextStreak: 0 };
  const nextStreak = streak + 1;
  return { correct: true, points: 10 + Math.min(20, (nextStreak - 1) * 2), nextStreak };
}

export function intervalBetween(lowMidi: number, highMidi: number): IntervalQuality {
  const delta = Math.abs(highMidi - lowMidi) % 12;
  return INTERVALS.find((item) => item.semitones === delta)?.id ?? "P8";
}

export function chordQualityFromNotes(notes: readonly number[]): PianoChordId | "unknown" {
  if (notes.length < 3) return "unknown";
  const root = Math.min(...notes);
  const set = new Set(notes.map((midi) => (midi - root) % 12));
  const matches = (steps: readonly number[]) => steps.every((step) => set.has(step % 12));
  if (matches(CHORD_STEPS.add9) && notes.length >= 4) return "add9";
  if (matches(CHORD_STEPS.seventh) && notes.length >= 4) return "seventh";
  if (matches(CHORD_STEPS.sus)) return "sus";
  if (matches(CHORD_STEPS.minor)) return "minor";
  if (matches(CHORD_STEPS.major)) return "major";
  return "unknown";
}

export function rhythmBeatIndex(elapsedMs: number, bpm: number): number {
  const beatMs = 60000 / Math.max(1, bpm);
  return Math.max(0, Math.floor(elapsedMs / beatMs));
}

export function scoreRhythmTap(expectedMs: number, actualMs: number, windowMs = 120): {
  hit: boolean;
  errorMs: number;
  points: number;
} {
  const errorMs = actualMs - expectedMs;
  const abs = Math.abs(errorMs);
  if (abs <= windowMs * 0.35) return { hit: true, errorMs, points: 10 };
  if (abs <= windowMs) return { hit: true, errorMs, points: 6 };
  return { hit: false, errorMs, points: 0 };
}

export function summarizeRhythm(errors: readonly number[], windowMs = 120): RhythmScore {
  if (!errors.length) {
    return { hits: 0, misses: 0, accuracyPct: 0, averageErrorMs: 0, grade: "off" };
  }
  let hits = 0;
  let sum = 0;
  for (const error of errors) {
    sum += error;
    if (Math.abs(error) <= windowMs) hits += 1;
  }
  const misses = errors.length - hits;
  const averageErrorMs = Math.round(sum / errors.length);
  const accuracyPct = Math.round((hits / errors.length) * 1000) / 10;
  let grade: RhythmScore["grade"] = "off";
  if (accuracyPct >= 90 && Math.abs(averageErrorMs) <= 25) grade = "perfect";
  else if (accuracyPct >= 70) grade = averageErrorMs < -30 ? "rushing" : averageErrorMs > 30 ? "dragging" : "steady";
  else if (averageErrorMs < -30) grade = "rushing";
  else if (averageErrorMs > 30) grade = "dragging";
  return { hits, misses, accuracyPct, averageErrorMs, grade };
}

export function localPianoTips(mode: "scale" | "chord" | "sight" | "ear" | "rhythm", detail: string): string[] {
  if (mode === "scale") {
    return [
      `Play ${detail} slowly with a quiet thumb crossing. Even tone matters more than speed.`,
      "Say the note names out loud so the hand and ear stay together.",
    ];
  }
  if (mode === "chord") {
    return [
      `${detail} is a stack of intervals. Find the root, then the third, then the fifth.`,
      "Inversions keep the same notes and change which one sits in the bass.",
    ];
  }
  if (mode === "sight") {
    return [
      "Read the staff from the clef: treble G sits on the second line, bass F sits on the fourth.",
      "Name the note before you tap the key.",
    ];
  }
  if (mode === "ear") {
    return [
      "Sing the first pitch, then the second. The distance is the interval.",
      "Major chords sound bright; minor chords sound darker because of the lowered third.",
    ];
  }
  return [
    "Tap with the click, not after it. If you rush, wait for the next gold flash.",
    detail,
  ];
}


// Keep the whole active clef available regardless of the exploration octave.
export function keyboardRange(clef: ClefId | null, shift: number) {
  if (clef === "bass") return { low: 43, high: 60 };
  if (clef === "treble") return { low: 60, high: 79 };
  return { low: PIANO_LOW_MIDI + 12 * shift, high: PIANO_HIGH_MIDI + 12 * shift };
}
