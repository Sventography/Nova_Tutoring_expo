/**
 * Learn to Sing pitch engine.
 * Reuses Night Studio singing-coach music math, and adds autocorrelation
 * pitch detection plus vocal-range / warm-up / breath teaching data.
 */

import {
  centsBetween,
  frequencyToMidi,
  midiToFrequency,
  noteNameFromMidi,
} from "../../../singingCoach/pitchDetector";

export type VocalFach = "soprano" | "alto" | "tenor" | "baritone";

export type NoteInfo = {
  noteName: string;
  octave: number;
  midi: number;
  targetHz: number;
  centsOffset: number;
  locked: boolean;
  label: string;
};

export type VocalRangeSpec = {
  id: VocalFach;
  label: string;
  lowMidi: number;
  highMidi: number;
  tonicMidi: number;
  summary: string;
};

export type WarmupNote = {
  midi: number;
  holdMs: number;
  label: string;
};

export type WarmupExercise = {
  id: string;
  title: string;
  kind: "lip-trill" | "siren" | "major-scale" | "minor-scale" | "arpeggio";
  summary: string;
  teach: string;
  notesFor: (range: VocalFach) => WarmupNote[];
};

export type BreathPattern = {
  id: "four-seven-eight" | "sustained";
  title: string;
  summary: string;
  teach: string;
  phases: ReadonlyArray<{ name: string; seconds: number; cue: string }>;
};

const NOTE_LETTERS = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;
const LOCK_CENTS = 15;
const MIN_HZ = 70;
const MAX_HZ = 1100;
const RMS_GATE = 0.012;

export const VOCAL_RANGES: readonly VocalRangeSpec[] = [
  {
    id: "soprano",
    label: "Soprano",
    lowMidi: 60,
    highMidi: 84,
    tonicMidi: 67,
    summary: "C4 to C6. Bright upper voice with a comfortable G4 home pitch.",
  },
  {
    id: "alto",
    label: "Alto",
    lowMidi: 53,
    highMidi: 77,
    tonicMidi: 60,
    summary: "F3 to F5. Warm middle voice centered on C4.",
  },
  {
    id: "tenor",
    label: "Tenor",
    lowMidi: 48,
    highMidi: 72,
    tonicMidi: 55,
    summary: "C3 to C5. Higher male or changing voice centered on G3.",
  },
  {
    id: "baritone",
    label: "Baritone",
    lowMidi: 45,
    highMidi: 69,
    tonicMidi: 52,
    summary: "A2 to A4. Lower voice centered on E3.",
  },
];

export function vocalRangeById(id: VocalFach): VocalRangeSpec {
  return VOCAL_RANGES.find((range) => range.id === id) ?? VOCAL_RANGES[1];
}

export function midiInRange(midi: number, range: VocalFach): boolean {
  const spec = vocalRangeById(range);
  return midi >= spec.lowMidi && midi <= spec.highMidi;
}

export function clampCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.max(-50, Math.min(50, cents));
}

export function hzToNoteInfo(frequencyHz: number, targetHz?: number): NoteInfo | null {
  if (!(frequencyHz > 0) || !Number.isFinite(frequencyHz)) return null;
  const midiExact = frequencyToMidi(frequencyHz);
  const midi = Math.round(midiExact);
  const nearestHz = midiToFrequency(midi);
  const compareHz = targetHz && targetHz > 0 ? targetHz : nearestHz;
  const rawCents = centsBetween(frequencyHz, compareHz);
  const centsOffset = clampCents(rawCents);
  const octave = Math.floor(midi / 12) - 1;
  const noteName = NOTE_LETTERS[((midi % 12) + 12) % 12];
  return {
    noteName,
    octave,
    midi,
    targetHz: nearestHz,
    centsOffset,
    locked: Math.abs(rawCents) <= LOCK_CENTS,
    label: noteNameFromMidi(midi),
  };
}

export function rms(frame: ArrayLike<number>): number {
  if (!frame.length) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  return Math.sqrt(sum / frame.length);
}

/**
 * Fundamental frequency via normalized autocorrelation.
 * Quiet, unvoiced, or out-of-range frames return 0.
 */
export function detectPitchHz(
  pcm: ArrayLike<number>,
  sampleRate: number,
  options: { minHz?: number; maxHz?: number; rmsGate?: number } = {},
): number {
  if (!pcm || pcm.length < 64 || !(sampleRate > 0)) return 0;
  const gate = options.rmsGate ?? RMS_GATE;
  if (rms(pcm) < gate) return 0;

  const minHz = options.minHz ?? MIN_HZ;
  const maxHz = options.maxHz ?? MAX_HZ;
  const minLag = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxLag = Math.min(Math.floor(pcm.length / 2) - 1, Math.floor(sampleRate / minHz));
  if (maxLag <= minLag) return 0;

  let energy = 0;
  for (let i = 0; i < pcm.length; i++) energy += pcm[i] * pcm[i];
  if (!(energy > 0)) return 0;

  const corr = new Float32Array(maxLag + 1);
  let bestLag = -1;
  let bestValue = 0;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let energyLag = 0;
    const limit = pcm.length - lag;
    for (let i = 0; i < limit; i++) {
      sum += pcm[i] * pcm[i + lag];
      energyLag += pcm[i + lag] * pcm[i + lag];
    }
    const denom = Math.sqrt(energy * Math.max(energyLag, 1e-12));
    const value = denom > 0 ? sum / denom : 0;
    corr[lag] = value;
    if (value > bestValue) {
      bestValue = value;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestValue < 0.55) return 0;

  // Prefer the first strong peak so octave-low errors are less likely.
  const threshold = Math.max(0.55, bestValue * 0.9);
  for (let lag = minLag; lag <= maxLag; lag++) {
    if (corr[lag] >= threshold && corr[lag] >= (corr[lag - 1] ?? 0) && corr[lag] >= (corr[lag + 1] ?? 0)) {
      bestLag = lag;
      bestValue = corr[lag];
      break;
    }
  }

  let refined = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const s0 = corr[bestLag - 1];
    const s1 = corr[bestLag];
    const s2 = corr[bestLag + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) refined = bestLag + (s2 - s0) / denom;
  }

  const frequencyHz = sampleRate / refined;
  if (!(frequencyHz >= minHz && frequencyHz <= maxHz)) return 0;
  return frequencyHz;
}

export function syntheticSinePcm(
  frequencyHz: number,
  sampleRate: number,
  length: number,
  amplitude = 0.4,
): Float32Array {
  const frame = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    frame[i] = amplitude * Math.sin((2 * Math.PI * frequencyHz * i) / sampleRate);
  }
  return frame;
}

export function centsFrequency(baseHz: number, cents: number): number {
  return baseHz * Math.pow(2, cents / 1200);
}

/** Simulator cents are always relative to the active exercise target, never a hardcoded tonic. */
export function simulatorHzForTarget(targetMidi: number, cents: number): number {
  return centsFrequency(midiToFrequency(targetMidi), cents);
}

export function simulatorCentsFromHz(hz: number, targetMidi: number): number {
  const targetHz = midiToFrequency(targetMidi);
  if (!(hz > 0) || !(targetHz > 0)) return 0;
  return Math.round(1200 * Math.log2(hz / targetHz));
}

function note(midi: number, holdMs: number, label?: string): WarmupNote {
  return { midi, holdMs, label: label ?? noteNameFromMidi(midi) };
}

function scaleNotes(tonic: number, steps: readonly number[], holdMs: number, names: readonly string[]): WarmupNote[] {
  return steps.map((step, index) => note(tonic + step, holdMs, `${names[index]} · ${noteNameFromMidi(tonic + step)}`));
}

export const VOCAL_WARMUPS: readonly WarmupExercise[] = [
  {
    id: "lip-trills",
    title: "Lip Trills",
    kind: "lip-trill",
    summary: "Buzz the lips on a gentle 5-note climb so the voice stays easy.",
    teach: "Keep the cheeks loose. If the trill stops, use less air and a smaller mouth shape.",
    notesFor: (range) => {
      const tonic = vocalRangeById(range).tonicMidi;
      return [0, 2, 4, 5, 7, 5, 4, 2, 0].map((step, index) =>
        note(tonic + step, index === 4 ? 900 : 700, `Trill ${noteNameFromMidi(tonic + step)}`),
      );
    },
  },
  {
    id: "sirens",
    title: "Sirens",
    kind: "siren",
    summary: "Glide from the low edge of the range to the high edge and back.",
    teach: "Slide like a siren without a break. The jaw stays quiet while the pitch travels.",
    notesFor: (range) => {
      const spec = vocalRangeById(range);
      const mid = spec.tonicMidi;
      return [
        note(spec.lowMidi + 2, 1400, `Low ${noteNameFromMidi(spec.lowMidi + 2)}`),
        note(mid, 900, `Mid ${noteNameFromMidi(mid)}`),
        note(Math.min(spec.highMidi - 2, mid + 12), 1400, `High ${noteNameFromMidi(Math.min(spec.highMidi - 2, mid + 12))}`),
        note(mid, 900, `Mid ${noteNameFromMidi(mid)}`),
        note(spec.lowMidi + 2, 1400, `Low ${noteNameFromMidi(spec.lowMidi + 2)}`),
      ];
    },
  },
  {
    id: "major-arpeggio",
    title: "Major Arpeggio",
    kind: "arpeggio",
    summary: "Leap Do-Mi-Sol-Do and land each chord tone cleanly.",
    teach: "Think the chord before the leap. Arrive on the note, then hold.",
    notesFor: (range) => {
      const tonic = vocalRangeById(range).tonicMidi;
      return [0, 4, 7, 12, 7, 4, 0].map((step, index) =>
        note(tonic + step, index === 3 ? 1400 : 1100, `Arp ${noteNameFromMidi(tonic + step)}`),
      );
    },
  },
];

export const SCALE_DRILLS: readonly WarmupExercise[] = [
  {
    id: "major-pentascale",
    title: "5-Note Major Scale",
    kind: "major-scale",
    summary: "Sing Do-Re-Mi-Fa-Sol and keep every step inside the gold lock.",
    teach: "Hear the next pitch before you sing it. Step, do not scoop.",
    notesFor: (range) =>
      scaleNotes(vocalRangeById(range).tonicMidi, [0, 2, 4, 5, 7], 1200, ["Do", "Re", "Mi", "Fa", "Sol"]),
  },
  {
    id: "minor-pentascale",
    title: "5-Note Minor Scale",
    kind: "minor-scale",
    summary: "Sing a natural-minor pentascale and feel the lowered third.",
    teach: "The third is one half-step closer than major. Keep it dark, not flat of the target.",
    notesFor: (range) =>
      scaleNotes(vocalRangeById(range).tonicMidi, [0, 2, 3, 5, 7], 1200, ["Do", "Re", "Me", "Fa", "Sol"]),
  },
  {
    id: "major-octave",
    title: "Major Octave Scale",
    kind: "major-scale",
    summary: "Climb a full major octave and return without rushing the top.",
    teach: "Keep the same easy volume on the high notes. Do not shout the octave.",
    notesFor: (range) => {
      const tonic = vocalRangeById(range).tonicMidi;
      const up = [0, 2, 4, 5, 7, 9, 11, 12];
      const down = [11, 9, 7, 5, 4, 2, 0];
      return [...up, ...down].map((step) => note(tonic + step, 900));
    },
  },
];

export const BREATH_PATTERNS: readonly BreathPattern[] = [
  {
    id: "four-seven-eight",
    title: "4-7-8 Breath",
    summary: "Inhale 4, hold 7, exhale 8. The ring is your pacing teacher.",
    teach: "Breathe low into the ribs. The hold is quiet, and the exhale is a thin, even stream.",
    phases: [
      { name: "Inhale", seconds: 4, cue: "Sip air through the nose for 4." },
      { name: "Hold", seconds: 7, cue: "Keep the ribs open and hold for 7." },
      { name: "Exhale", seconds: 8, cue: "Release a steady stream for 8." },
    ],
  },
  {
    id: "sustained",
    title: "Sustained Note Breath",
    summary: "Hold one comfortable pitch for 8 seconds on a single breath.",
    teach: "Start the tone after the inhale. Keep the pitch locked while the air slowly leaves.",
    phases: [
      { name: "Inhale", seconds: 4, cue: "Fill low and wide for 4." },
      { name: "Sing", seconds: 8, cue: "Hold the target note for 8 even seconds." },
      { name: "Recover", seconds: 4, cue: "Rest the voice and reset the jaw." },
    ],
  },
];

export function warmupById(id: string): WarmupExercise {
  return VOCAL_WARMUPS.find((item) => item.id === id) ?? SCALE_DRILLS.find((item) => item.id === id) ?? VOCAL_WARMUPS[0];
}

export function exerciseDurationMs(notes: readonly WarmupNote[]): number {
  return notes.reduce((sum, item) => sum + item.holdMs, 0);
}

export function targetNoteAtTime(timeMs: number, notes: readonly WarmupNote[]): WarmupNote {
  if (!notes.length) return { midi: 69, holdMs: 1000, label: "A4" };
  let elapsed = 0;
  for (const item of notes) {
    elapsed += item.holdMs;
    if (timeMs < elapsed) return item;
  }
  return notes[notes.length - 1];
}

export function localSingingTips(centsOffset: number, locked: boolean, range: VocalFach): string[] {
  const spec = vocalRangeById(range);
  if (locked) {
    return [
      `You are locked inside ±15 cents in the ${spec.label} range. Keep that easy breath.`,
      "Play the target once more, then sing the next step without scooping.",
    ];
  }
  if (centsOffset <= -15) {
    return [
      "The pitch is sitting flat. Take a lower breath and let the note ring instead of pushing.",
      "Hum the target first, then open to an easy 'ah' on the same pitch.",
    ];
  }
  if (centsOffset >= 15) {
    return [
      "The pitch is climbing sharp. Soften the jaw and enter the note from underneath.",
      "Match the reference in your head before you sing, then keep the volume modest.",
    ];
  }
  return [
    "You are close. Hold a smaller, steadier stream of air so the pitch can settle.",
    spec.summary,
  ];
}

export { centsBetween, frequencyToMidi, midiToFrequency, noteNameFromMidi };
