/**
 * Guitar and ukulele teaching engine.
 * Reuses Night Studio guitar-neck tunings and major/minor shapes, then adds
 * 7ths, barre, power chords, ukulele, strumming patterns, and tempo-ramp math.
 */

import {
  STRING_MIDI as GUITAR_NECK_MIDI,
  chordFrets as guitarNeckChordFrets,
  midiAt as guitarNeckMidiAt,
  noteLabel as guitarNeckNoteLabel,
} from "../../../../app/_lib/guitarNeck";

export type InstrumentId = "guitar" | "ukulele";
export type FingerMark = 1 | 2 | 3 | 4 | "O" | "X";
export type StrumStroke = "D" | "U" | "x" | "-";

export type ChordShape = {
  id: string;
  name: string;
  instrument: InstrumentId;
  family: "open-major" | "open-minor" | "seventh" | "barre" | "power" | "ukulele";
  frets: readonly number[];
  fingers: readonly FingerMark[];
  teach: string;
};

export type StrumPattern = {
  id: string;
  title: string;
  meter: "4/4" | "6/8";
  strokes: readonly StrumStroke[];
  teach: string;
};

export type ChordProgression = {
  id: string;
  title: string;
  instrument: InstrumentId;
  chords: readonly string[];
  teach: string;
};

export const GUITAR_TUNING = ["E", "A", "D", "G", "B", "E"] as const;
export const UKULELE_TUNING = ["G", "C", "E", "A"] as const;
export const GUITAR_OPEN_MIDI = [40, 45, 50, 55, 59, 64] as const;
export const UKULELE_OPEN_MIDI = [67, 60, 64, 69] as const;
export const FRET_COUNT = 12;
export const MIN_BPM = 40;
export const MAX_BPM = 200;
export const RAMP_STEP = 5;
export const RAMP_EVERY_BARS = 4;

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

export function openMidi(instrument: InstrumentId): readonly number[] {
  return instrument === "ukulele" ? UKULELE_OPEN_MIDI : GUITAR_OPEN_MIDI;
}

export function stringCount(instrument: InstrumentId): number {
  return instrument === "ukulele" ? 4 : 6;
}

export function midiAt(instrument: InstrumentId, stringIndex: number, fret: number): number {
  const open = openMidi(instrument);
  if (!Number.isInteger(stringIndex) || stringIndex < 0 || stringIndex >= open.length) {
    throw new Error("Invalid string");
  }
  if (!Number.isInteger(fret) || fret < 0 || fret > FRET_COUNT) throw new Error("Invalid fret");
  if (instrument === "guitar") return guitarNeckMidiAt(stringIndex, fret);
  return open[stringIndex] + fret;
}

export function noteLabel(midi: number): string {
  if (midi >= 40 && midi <= 76) {
    try {
      return guitarNeckNoteLabel(midi);
    } catch {
      // Fall through to the shared spelling below.
    }
  }
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return NOTE_NAMES[pc] + octave;
}

export function inspectFret(instrument: InstrumentId, stringIndex: number, fret: number): {
  midi: number;
  label: string;
  openName: string;
} {
  const midi = midiAt(instrument, stringIndex, fret);
  const open = instrument === "ukulele" ? UKULELE_TUNING[stringIndex] : GUITAR_TUNING[stringIndex];
  return { midi, label: noteLabel(midi), openName: open };
}

function fingersFromFrets(frets: readonly number[]): FingerMark[] {
  const used = frets.filter((fret) => fret > 0);
  const unique = [...new Set(used)].sort((a, b) => a - b);
  return frets.map((fret) => {
    if (fret < 0) return "X";
    if (fret === 0) return "O";
    const rank = unique.indexOf(fret) + 1;
    return (Math.min(4, Math.max(1, rank)) as 1 | 2 | 3 | 4);
  });
}

function guitarShape(
  id: string,
  name: string,
  family: ChordShape["family"],
  frets: readonly number[],
  teach: string,
  fingers?: readonly FingerMark[],
): ChordShape {
  return {
    id,
    name,
    instrument: "guitar",
    family,
    frets,
    fingers: fingers ?? fingersFromFrets(frets),
    teach,
  };
}

function ukeShape(
  id: string,
  name: string,
  frets: readonly number[],
  teach: string,
  fingers?: readonly FingerMark[],
): ChordShape {
  return {
    id,
    name,
    instrument: "ukulele",
    family: "ukulele",
    frets,
    fingers: fingers ?? fingersFromFrets(frets),
    teach,
  };
}

export const GUITAR_CHORDS: readonly ChordShape[] = [
  guitarShape("g-c", "C", "open-major", guitarNeckChordFrets("C", "major"), "Ring finger on A3, middle on D2, index on B1. Keep the high E open.", ["X", 3, 2, "O", 1, "O"]),
  guitarShape("g-d", "D", "open-major", guitarNeckChordFrets("D", "major"), "Triangle on the top three strings. Mute low E and A.", ["X", "X", "O", 1, 3, 2]),
  guitarShape("g-e", "E", "open-major", guitarNeckChordFrets("E", "major"), "Classic open E. All six strings can ring.", ["O", 2, 3, 1, "O", "O"]),
  guitarShape("g-g", "G", "open-major", guitarNeckChordFrets("G", "major"), "Campfire G. Stretch the pinky to the high E if it stays relaxed.", [2, 1, "O", "O", "O", 3]),
  guitarShape("g-a", "A", "open-major", guitarNeckChordFrets("A", "major"), "Three fingers in a row on fret 2. Mute the low E.", ["X", "O", 1, 2, 3, "O"]),
  guitarShape("g-am", "Am", "open-minor", guitarNeckChordFrets("A", "minor"), "Like E major, shifted onto the A string.", ["X", "O", 2, 3, 1, "O"]),
  guitarShape("g-em", "Em", "open-minor", guitarNeckChordFrets("E", "minor"), "Two fingers only. A friendly first minor chord.", ["O", 2, 3, "O", "O", "O"]),
  guitarShape("g-dm", "Dm", "open-minor", guitarNeckChordFrets("D", "minor"), "Sad cousin of D major. Keep the high E on fret 1.", ["X", "X", "O", 2, 3, 1]),
  guitarShape("g-a7", "A7", "seventh", [-1, 0, 2, 0, 2, 0], "Lift the middle finger off A major and the chord turns bluesy.", ["X", "O", 1, "O", 2, "O"]),
  guitarShape("g-d7", "D7", "seventh", [-1, -1, 0, 2, 1, 2], "D major with the top note lowered. Great before G.", ["X", "X", "O", 2, 1, 3]),
  guitarShape("g-e7", "E7", "seventh", [0, 2, 0, 1, 0, 0], "Open E with the D string released. A blues doorway.", ["O", 2, "O", 1, "O", "O"]),
  guitarShape("g-g7", "G7", "seventh", [3, 2, 0, 0, 0, 1], "G major with the high E on fret 1. Pulls toward C.", [3, 2, "O", "O", "O", 1]),
  guitarShape("g-c7", "C7", "seventh", [-1, 3, 2, 3, 1, 0], "C major plus B♭ on the G string.", ["X", 3, 2, 4, 1, "O"]),
  guitarShape("g-f", "F", "barre", guitarNeckChordFrets("F", "major"), "Barre fret 1 with the index, then build an E-major shape.", [1, 3, 4, 2, 1, 1]),
  guitarShape("g-bm", "Bm", "barre", guitarNeckChordFrets("B", "minor"), "Barre fret 2, Am shape. Keep the barre close to the fret.", ["X", 1, 3, 4, 2, 1]),
  guitarShape("g-b", "B", "barre", guitarNeckChordFrets("B", "major"), "Barre fret 2, A-major shape.", ["X", 1, 3, 4, 4, 1]),
  guitarShape("g-b7", "B7", "seventh", [-1, 2, 1, 2, 0, 2], "Compact B7. Mute the low E and keep the high strings ringing.", ["X", 2, 1, 3, "O", 4]),
  guitarShape("g-e5", "E5", "power", [0, 2, 2, -1, -1, -1], "Root and fifth only. Let the low strings roar, mute the rest.", ["O", 1, 2, "X", "X", "X"]),
  guitarShape("g-a5", "A5", "power", [-1, 0, 2, 2, -1, -1], "A power chord. Two fingers, no third, so it is neither major nor minor.", ["X", "O", 1, 2, "X", "X"]),
  guitarShape("g-d5", "D5", "power", [-1, -1, 0, 2, 3, -1], "D power chord on the middle strings.", ["X", "X", "O", 1, 2, "X"]),
  guitarShape("g-g5", "G5", "power", [3, 5, 5, -1, -1, -1], "Movable G5. Same shape as E5, shifted up.", [1, 3, 4, "X", "X", "X"]),
];

export const UKULELE_CHORDS: readonly ChordShape[] = [
  ukeShape("u-c", "C", [0, 0, 0, 3], "One finger on the A string, third fret. The first uke chord.", ["O", "O", "O", 3]),
  ukeShape("u-g", "G", [0, 2, 3, 2], "A little triangle. Keep the G string open.", ["O", 1, 3, 2]),
  ukeShape("u-am", "Am", [2, 0, 0, 0], "Index on G string, second fret.", [2, "O", "O", "O"]),
  ukeShape("u-f", "F", [2, 0, 1, 0], "Two fingers, close together.", [2, "O", 1, "O"]),
  ukeShape("u-dm", "Dm", [2, 2, 1, 0], "A tight cluster. Press just behind each fret.", [2, 3, 1, "O"]),
  ukeShape("u-em", "Em", [0, 4, 3, 2], "Stretch carefully. Thumb stays behind the neck.", ["O", 3, 2, 1]),
  ukeShape("u-a", "A", [2, 1, 0, 0], "Two-finger A. Bright and easy.", [2, 1, "O", "O"]),
  ukeShape("u-d", "D", [2, 2, 2, 0], "Barre or three fingers on fret 2.", [1, 2, 3, "O"]),
  ukeShape("u-g7", "G7", [0, 2, 1, 2], "G with a bluesy seventh. Leads home to C.", ["O", 2, 1, 3]),
  ukeShape("u-c7", "C7", [0, 0, 0, 1], "C with the A string on fret 1.", ["O", "O", "O", 1]),
  ukeShape("u-e7", "E7", [1, 2, 0, 2], "A useful uke seventh for island grooves.", [1, 2, "O", 3]),
  ukeShape("u-bb", "B♭", [3, 2, 1, 1], "Barre the first fret on E and A, then add C and G.", [3, 2, 1, 1]),
];

export const ALL_CHORDS: readonly ChordShape[] = [...GUITAR_CHORDS, ...UKULELE_CHORDS];

export function chordsFor(instrument: InstrumentId, family?: ChordShape["family"]): ChordShape[] {
  return ALL_CHORDS.filter((chord) => chord.instrument === instrument && (!family || chord.family === family));
}

export function chordById(id: string): ChordShape {
  return ALL_CHORDS.find((chord) => chord.id === id) ?? GUITAR_CHORDS[0];
}

export function chordByName(instrument: InstrumentId, name: string): ChordShape | undefined {
  return ALL_CHORDS.find((chord) => chord.instrument === instrument && chord.name === name);
}

export const STRUM_PATTERNS: readonly StrumPattern[] = [
  {
    id: "folk",
    title: "Folk",
    meter: "4/4",
    strokes: ["D", "D", "U", "U", "D", "U"],
    teach: "Down on the beat, then catch the off-beats with relaxed up-strums.",
  },
  {
    id: "pop",
    title: "Pop",
    meter: "4/4",
    strokes: ["D", "-", "D", "U", "-", "U", "D", "U"],
    teach: "Leave air on beat 2. The missing down-strum is what makes it bounce.",
  },
  {
    id: "reggae",
    title: "Reggae",
    meter: "4/4",
    strokes: ["-", "D", "-", "D", "-", "D", "-", "D"],
    teach: "Skip the downbeats. The chop lives on the off-beat.",
  },
  {
    id: "ballad",
    title: "Ballad",
    meter: "4/4",
    strokes: ["D", "-", "-", "U", "D", "U"],
    teach: "Let beat 1 ring, then answer with a gentle up-strum.",
  },
  {
    id: "waltz",
    title: "6/8 Waltz",
    meter: "6/8",
    strokes: ["D", "-", "-", "D", "U", "-"],
    teach: "Feel two groups of three. Strong down, then a lighter down-up.",
  },
];

export function patternById(id: string): StrumPattern {
  return STRUM_PATTERNS.find((pattern) => pattern.id === id) ?? STRUM_PATTERNS[0];
}

export function strokeAtBeat(pattern: StrumPattern, stepIndex: number): StrumStroke {
  const strokes = pattern.strokes;
  if (!strokes.length) return "-";
  const index = ((stepIndex % strokes.length) + strokes.length) % strokes.length;
  return strokes[index];
}

export const PROGRESSIONS: readonly ChordProgression[] = [
  {
    id: "g-c-d",
    title: "G → C → D",
    instrument: "guitar",
    chords: ["G", "C", "D"],
    teach: "The folk doorway. Keep the strumming hand moving while the fretting hand changes.",
  },
  {
    id: "am-f-c-g",
    title: "Am → F → C → G",
    instrument: "guitar",
    chords: ["Am", "F", "C", "G"],
    teach: "A pop loop. F is the stretch; plant the barre before the strum.",
  },
  {
    id: "e-a-b7",
    title: "E → A → B7",
    instrument: "guitar",
    chords: ["E", "A", "B7"],
    teach: "Open E and A, then land B7. Watch the muted low E on A and B7.",
  },
  {
    id: "uke-c-am-f-g",
    title: "C → Am → F → G",
    instrument: "ukulele",
    chords: ["C", "Am", "F", "G"],
    teach: "The island pop loop. Small fingers, quiet changes.",
  },
  {
    id: "uke-c-f-g7",
    title: "C → F → G7 → C",
    instrument: "ukulele",
    chords: ["C", "F", "G7", "C"],
    teach: "Hear G7 pull back home to C.",
  },
];

export function progressionsFor(instrument: InstrumentId): ChordProgression[] {
  return PROGRESSIONS.filter((item) => item.instrument === instrument);
}

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 80;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bpm)));
}

export function msPerBeat(bpm: number): number {
  return 60000 / clampBpm(bpm);
}

export function tapTempoBpm(tapsMs: readonly number[]): number | null {
  if (tapsMs.length < 2) return null;
  const intervals: number[] = [];
  for (let i = 1; i < tapsMs.length; i++) {
    const gap = tapsMs[i] - tapsMs[i - 1];
    if (gap > 0) intervals.push(gap);
  }
  if (!intervals.length) return null;
  const recent = intervals.slice(-4);
  const average = recent.reduce((sum, value) => sum + value, 0) / recent.length;
  return clampBpm(60000 / average);
}

export function rampTempo(currentBpm: number, completedBars: number, enabled: boolean): number {
  const bpm = clampBpm(currentBpm);
  if (!enabled || completedBars <= 0) return bpm;
  const steps = Math.floor(completedBars / RAMP_EVERY_BARS);
  return clampBpm(bpm + steps * RAMP_STEP);
}

export function nextRampBpm(currentBpm: number, completedBars: number, enabled: boolean): number {
  if (!enabled) return clampBpm(currentBpm);
  if (completedBars > 0 && completedBars % RAMP_EVERY_BARS === 0) {
    return clampBpm(currentBpm + RAMP_STEP);
  }
  return clampBpm(currentBpm);
}

export type FretTap = { stringIndex: number; fret: number };

export function requiredChordTaps(chord: ChordShape): FretTap[] {
  return chord.frets
    .map((fret, stringIndex) => ({ stringIndex, fret }))
    .filter((tap) => tap.fret > 0);
}

export function validateChordShape(chord: ChordShape, taps: readonly FretTap[]): boolean {
  const needed = requiredChordTaps(chord);
  if (!needed.length) return taps.length === 0 || taps.every((tap) => tap.fret === 0);
  return taps.length === needed.length && needed.every((need) => taps.some((tap) => tap.stringIndex === need.stringIndex && tap.fret === need.fret));
}

export function scoreBeatSwitch(elapsedMs: number, beatMs: number, windowMs = 180): {
  onBeat: boolean;
  errorMs: number;
} {
  if (!(beatMs > 0)) return { onBeat: false, errorMs: elapsedMs };
  const nearest = Math.round(elapsedMs / beatMs) * beatMs;
  const errorMs = elapsedMs - nearest;
  return { onBeat: Math.abs(errorMs) <= windowMs, errorMs };
}

export function chordSwitchScore(switches: number, elapsedMs: number): { perMinute: number; switches: number } {
  const minutes = Math.max(elapsedMs, 1) / 60000;
  return { switches, perMinute: Math.round((switches / minutes) * 10) / 10 };
}

export function localGuitarTips(instrument: InstrumentId, chordName: string, switches: number): string[] {
  const tips = [
    instrument === "ukulele"
      ? "Keep the uke tucked close and strum with the index finger, not a stiff pick grip."
      : "Thumb behind the neck, fingertips close to the frets, and let unused strings stay quiet.",
    `Plant ${chordName} before the next downbeat so the change does not steal the groove.`,
  ];
  if (switches < 8) {
    tips.push("Slow the metronome until every change lands cleanly, then add 5 BPM.");
  } else {
    tips.push("Your hands are finding the shapes. Keep the strumming hand moving even when a finger misses.");
  }
  return tips;
}

export { GUITAR_NECK_MIDI };
