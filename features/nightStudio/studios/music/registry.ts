import type { NightStudioModuleMeta } from "../types";

export const MUSIC_STUDIO_MODULES: readonly NightStudioModuleMeta[] = [
  {
    id: "learn-to-sing",
    title: "Learn to Sing",
    summary: "Live pitch meter, warm-ups, range drills, and breath pacing.",
    teachFocus: "Match pitch within ±15 cents and keep the tone steady.",
  },
  {
    id: "guitar-ukulele",
    title: "Guitar & Ukulele",
    summary: "Interactive necks, chord shapes, strumming patterns, and switch drills.",
    teachFocus: "Plant clean shapes and keep the strumming hand in time.",
  },
  {
    id: "piano",
    title: "Piano",
    summary: "Touch keyboard, scales, chords, sight-reading, ear training, and rhythm.",
    teachFocus: "Read the staff, hear the interval, and land the beat.",
  },
];
