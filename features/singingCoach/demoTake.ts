import { midiToFrequency, type PitchReading, noteNameFromMidi, frequencyToMidi } from "./pitchDetector";
import { targetMidiAtTime, type VocalSample } from "./vocalAnalysis";
import type { ExerciseNote } from "./exercises";

function readingFor(frequencyHz: number, confidence = 0.92): PitchReading {
  const midiExact = frequencyToMidi(frequencyHz);
  const midiNote = Math.round(midiExact);
  return {
    frequencyHz,
    confidence,
    noteName: noteNameFromMidi(midiNote),
    midiNote,
    centsOffset: (midiExact - midiNote) * 100,
  };
}

/** Synthetic reviewer take: starts a little flat, then settles near the target. */
export function buildDemoSamples(notes: readonly ExerciseNote[], hopMs = 50): VocalSample[] {
  const samples: VocalSample[] = [];
  const total = notes.reduce((sum, note) => sum + note.holdMs, 0);
  for (let timeMs = 0; timeMs < total; timeMs += hopMs) {
    const targetMidi = targetMidiAtTime(timeMs, notes);
    const targetHz = midiToFrequency(targetMidi);
    const progress = timeMs / Math.max(1, total);
    const cents = progress < 0.28 ? -22 : progress < 0.55 ? -8 : 4;
    samples.push({
      timeMs,
      targetMidi,
      reading: readingFor(targetHz * Math.pow(2, cents / 1200)),
    });
  }
  return samples;
}
