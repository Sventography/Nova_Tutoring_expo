import {
  centsBetween,
  midiToFrequency,
  noteNameFromMidi,
  type PitchReading,
} from "./pitchDetector";

export type PitchTendency = "in-tune" | "flat" | "sharp" | "pitchy";

export type VocalSample = {
  timeMs: number;
  reading: PitchReading;
  targetMidi: number;
};

export type CoachSummary = {
  whatWentWell: string;
  diagnosis: string;
  tips: string[];
};

export type VocalAttemptAnalysis = {
  accuracyPct: number;
  averageCentsOffset: number;
  pitchTendency: PitchTendency;
  stabilityScore: number;
  longestSteadyHoldMs: number;
  voicedFrames: number;
  coachSummary: CoachSummary;
};

const IN_TUNE_CENTS = 25;
const TENDENCY_CENTS = 15;
const PITCHY_STDDEV = 32;

function mean(values: number[]): number {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function stddev(values: number[]): number {
  if (values.length < 2) return 0;
  const avg = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function roundCents(value: number): number {
  return Math.round(value);
}

function pickTips(tendency: PitchTendency, averageCents: number, accuracyPct: number): string[] {
  const tips: string[] = [];
  if (tendency === "flat" || averageCents <= -TENDENCY_CENTS) {
    tips.push("Take a lower, quieter breath first, then let the pitch sit on a steady stream of air instead of pushing.");
    tips.push("Lift the soft palate as if starting a gentle yawn so the note has room to ring instead of sagging flat.");
  } else if (tendency === "sharp" || averageCents >= TENDENCY_CENTS) {
    tips.push("Relax the jaw and tongue before you sing so the note does not climb sharp as you hold it.");
    tips.push("Match the reference pitch in your head, then enter softly rather than attacking the note from above.");
  } else if (tendency === "pitchy") {
    tips.push("Hold a smaller, steadier breath and keep the jaw loose so the pitch does not wobble around the target.");
    tips.push("Listen to the reference note once more, then aim for one clear pitch instead of chasing every tiny change.");
  } else {
    tips.push("Keep the same easy breath support that held this note steady.");
    tips.push("Play the reference pitch again before the next try so your ear stays locked to the target.");
  }
  if (accuracyPct < 50 && tips.length < 3) {
    tips.push("Hum the target note first, then open to an easy 'ah' without changing the pitch.");
  }
  if (tips.length < 2) {
    tips.push("Match the reference pitch before singing, then hold it with a relaxed jaw.");
  }
  return tips.slice(0, 3);
}

function diagnose(
  tendency: PitchTendency,
  averageCents: number,
  firstHalf: number,
  secondHalf: number,
  targetLabel: string,
): string {
  const cents = Math.abs(roundCents(averageCents));
  if (tendency === "pitchy") {
    return `The pitch wavered around ${targetLabel} instead of settling. That pitchiness is the main thing to smooth out.`;
  }
  if (firstHalf > -IN_TUNE_CENTS && firstHalf < IN_TUNE_CENTS && secondHalf >= TENDENCY_CENTS) {
    return `You started on pitch, then drifted sharp on ${targetLabel}.`;
  }
  if (firstHalf > -IN_TUNE_CENTS && firstHalf < IN_TUNE_CENTS && secondHalf <= -TENDENCY_CENTS) {
    return `You started on pitch, then drifted flat on ${targetLabel}.`;
  }
  if (tendency === "flat") {
    return `You were averaging ${cents} cents flat of ${targetLabel}.`;
  }
  if (tendency === "sharp") {
    return `You were averaging ${cents} cents sharp of ${targetLabel}.`;
  }
  return `You stayed close to ${targetLabel}, averaging ${roundCents(averageCents)} cents from the target.`;
}

function praise(accuracyPct: number, holdMs: number, tendency: PitchTendency): string {
  if (accuracyPct >= 80 && tendency === "in-tune") {
    return "You found the target and held it with a clear, steady pitch. That is real singing control.";
  }
  if (holdMs >= 700) {
    return "You gave the note a real hold, which is exactly how pitch becomes reliable.";
  }
  if (accuracyPct >= 50) {
    return "Parts of this take already sat near the target. Your ear is starting to lock in.";
  }
  return "You sang into the exercise and gave the coach a real pitch to listen to. That is the right first step.";
}

/**
 * Compare sung pitch samples with one target note or a note sequence.
 * Unvoiced / silent frames are ignored so room noise does not tank the score.
 */
export function analyzeVocalAttempt(samples: readonly VocalSample[]): VocalAttemptAnalysis {
  const voiced = samples.filter((sample) => sample.reading.frequencyHz > 0 && sample.reading.confidence > 0);
  if (!voiced.length) {
    return {
      accuracyPct: 0,
      averageCentsOffset: 0,
      pitchTendency: "pitchy",
      stabilityScore: 0,
      longestSteadyHoldMs: 0,
      voicedFrames: 0,
      coachSummary: {
        whatWentWell: "The microphone stayed ready, and you can try again whenever you want.",
        diagnosis: "I could not hear a clear sung pitch. Room noise and silence are ignored on purpose.",
        tips: [
          "Sing a little closer to the microphone, on an easy 'ah' or hum.",
          "Play the reference note, match it in your head, then sing.",
        ],
      },
    };
  }

  const cents = voiced.map((sample) =>
    centsBetween(sample.reading.frequencyHz, midiToFrequency(sample.targetMidi)),
  );
  const inTune = cents.filter((value) => Math.abs(value) <= IN_TUNE_CENTS).length;
  const accuracyPct = Math.round((inTune / cents.length) * 1000) / 10;
  const averageCentsOffset = Math.round(mean(cents) * 10) / 10;
  const spread = stddev(cents);
  const stabilityScore = Math.max(0, Math.min(100, Math.round(100 - spread * 1.8)));

  const midpoint = Math.floor(cents.length / 2) || 1;
  const firstHalf = mean(cents.slice(0, midpoint));
  const secondHalf = mean(cents.slice(midpoint));

  let pitchTendency: PitchTendency = "in-tune";
  if (spread >= PITCHY_STDDEV) pitchTendency = "pitchy";
  else if (averageCentsOffset <= -TENDENCY_CENTS) pitchTendency = "flat";
  else if (averageCentsOffset >= TENDENCY_CENTS) pitchTendency = "sharp";

  let longestSteadyHoldMs = 0;
  let runStart: number | null = null;
  let lastTime = voiced[0].timeMs;
  for (let i = 0; i < voiced.length; i++) {
    const onPitch = Math.abs(cents[i]) <= IN_TUNE_CENTS;
    if (onPitch) {
      if (runStart == null) runStart = voiced[i].timeMs;
      lastTime = voiced[i].timeMs;
      longestSteadyHoldMs = Math.max(longestSteadyHoldMs, lastTime - runStart);
    } else {
      runStart = null;
    }
  }
  if (voiced.length === 1 && Math.abs(cents[0]) <= IN_TUNE_CENTS) longestSteadyHoldMs = 0;

  const uniqueTargets = new Set(voiced.map((sample) => sample.targetMidi));
  const targetMidi = voiced[Math.floor(voiced.length / 2)].targetMidi;
  const targetLabel = uniqueTargets.size > 1 ? "the target notes" : noteNameFromMidi(targetMidi);

  return {
    accuracyPct,
    averageCentsOffset,
    pitchTendency,
    stabilityScore,
    longestSteadyHoldMs: Math.round(longestSteadyHoldMs),
    voicedFrames: voiced.length,
    coachSummary: {
      whatWentWell: praise(accuracyPct, longestSteadyHoldMs, pitchTendency),
      diagnosis: diagnose(pitchTendency, averageCentsOffset, firstHalf, secondHalf, targetLabel),
      tips: pickTips(pitchTendency, averageCentsOffset, accuracyPct),
    },
  };
}

export function targetMidiAtTime(
  timeMs: number,
  targets: readonly { midi: number; holdMs: number }[],
): number {
  if (!targets.length) return 69;
  let elapsed = 0;
  for (const target of targets) {
    elapsed += target.holdMs;
    if (timeMs < elapsed) return target.midi;
  }
  return targets[targets.length - 1].midi;
}
