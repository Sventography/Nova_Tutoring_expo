import { midiToFrequency, noteNameFromMidi } from "./pitchDetector";

export type VocalRange = "low" | "medium" | "high";

export type ExerciseNote = {
  midi: number;
  holdMs: number;
  label: string;
};

export type SingingExercise = {
  id: string;
  title: string;
  summary: string;
  notesFor: (range: VocalRange) => ExerciseNote[];
};

const RANGE_TONIC: Record<VocalRange, number> = {
  low: 48, // C3
  medium: 60, // C4
  high: 67, // G4
};

function note(midi: number, holdMs: number, solfege?: string): ExerciseNote {
  const name = noteNameFromMidi(midi);
  return { midi, holdMs, label: solfege ? `${solfege} · ${name}` : name };
}

export const SINGING_EXERCISES: readonly SingingExercise[] = [
  {
    id: "match-the-note",
    title: "Match the Note",
    summary: "Hear one comfortable pitch, then hold it with a steady voice.",
    notesFor: (range) => [note(RANGE_TONIC[range] + (range === "medium" ? 9 : 0), 2800)],
  },
  {
    id: "three-note-warmup",
    title: "3-Note Warm-Up",
    summary: "Step Do-Re-Mi, matching each pitch before moving on.",
    notesFor: (range) => {
      const tonic = RANGE_TONIC[range];
      return [note(tonic, 1600, "Do"), note(tonic + 2, 1600, "Re"), note(tonic + 4, 1800, "Mi")];
    },
  },
  {
    id: "five-note-scale",
    title: "5-Note Scale",
    summary: "Sing a major pentascale and keep each step in tune.",
    notesFor: (range) => {
      const tonic = RANGE_TONIC[range];
      return [0, 2, 4, 5, 7].map((step, index) =>
        note(tonic + step, index === 4 ? 1800 : 1400, ["Do", "Re", "Mi", "Fa", "Sol"][index]),
      );
    },
  },
  {
    id: "interval-jump",
    title: "Interval Jump",
    summary: "Hear the root, then leap to the fifth and land cleanly.",
    notesFor: (range) => {
      const tonic = RANGE_TONIC[range];
      return [note(tonic, 1800, "Root"), note(tonic + 7, 2200, "5th")];
    },
  },
];

export function exerciseById(id: string): SingingExercise {
  return SINGING_EXERCISES.find((exercise) => exercise.id === id) ?? SINGING_EXERCISES[0];
}

export function exerciseDurationMs(notes: readonly ExerciseNote[]): number {
  return notes.reduce((sum, item) => sum + item.holdMs, 0);
}

export function frequencyForMidi(midi: number): number {
  return midiToFrequency(midi);
}
