/** Lightweight YIN pitch detector for sung notes. Pure TypeScript, no audio I/O. */

export type PitchReading = {
  frequencyHz: number;
  confidence: number;
  noteName: string;
  midiNote: number;
  centsOffset: number;
};

export const SILENCE_READING: PitchReading = {
  frequencyHz: 0,
  confidence: 0,
  noteName: "",
  midiNote: 0,
  centsOffset: 0,
};

const NOTE_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

const MIN_VOCAL_HZ = 70;
const MAX_VOCAL_HZ = 1100;
const DEFAULT_YIN_THRESHOLD = 0.15;
const DEFAULT_RMS_GATE = 0.012;
const DEFAULT_CONFIDENCE_GATE = 0.55;

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidi(frequencyHz: number): number {
  return 69 + 12 * Math.log2(frequencyHz / 440);
}

export function centsBetween(frequencyHz: number, targetHz: number): number {
  if (!(frequencyHz > 0) || !(targetHz > 0)) return 0;
  return 1200 * Math.log2(frequencyHz / targetHz);
}

export function noteNameFromMidi(midi: number): string {
  const rounded = Math.round(midi);
  const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
  const octave = Math.floor(rounded / 12) - 1;
  return name + octave;
}

export function rms(frame: ArrayLike<number>): number {
  if (!frame.length) return 0;
  let sum = 0;
  for (let i = 0; i < frame.length; i++) {
    const sample = frame[i];
    sum += sample * sample;
  }
  return Math.sqrt(sum / frame.length);
}

export type DetectPitchOptions = {
  yinThreshold?: number;
  rmsGate?: number;
  confidenceGate?: number;
  minHz?: number;
  maxHz?: number;
};

/**
 * Detect the fundamental of a PCM frame with YIN + cumulative mean normalization.
 * Quiet room noise, unvoiced frames, and out-of-range readings return silence.
 */
export function detectPitch(
  frame: ArrayLike<number>,
  sampleRate: number,
  options: DetectPitchOptions = {},
): PitchReading {
  if (!frame || frame.length < 64 || !(sampleRate > 0)) return SILENCE_READING;

  const rmsGate = options.rmsGate ?? DEFAULT_RMS_GATE;
  if (rms(frame) < rmsGate) return SILENCE_READING;

  const yinThreshold = options.yinThreshold ?? DEFAULT_YIN_THRESHOLD;
  const confidenceGate = options.confidenceGate ?? DEFAULT_CONFIDENCE_GATE;
  const minHz = options.minHz ?? MIN_VOCAL_HZ;
  const maxHz = options.maxHz ?? MAX_VOCAL_HZ;

  const half = Math.floor(frame.length / 2);
  const minTau = Math.max(2, Math.floor(sampleRate / maxHz));
  const maxTau = Math.min(half - 1, Math.floor(sampleRate / minHz));
  if (maxTau <= minTau) return SILENCE_READING;

  const yin = new Float32Array(maxTau + 1);
  for (let tau = 1; tau <= maxTau; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const delta = frame[i] - frame[i + tau];
      sum += delta * delta;
    }
    yin[tau] = sum;
  }

  yin[0] = 1;
  let running = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    running += yin[tau];
    yin[tau] = running > 0 ? (yin[tau] * tau) / running : 1;
  }

  let tau = minTau;
  let found = false;
  while (tau <= maxTau) {
    if (yin[tau] < yinThreshold) {
      while (tau + 1 <= maxTau && yin[tau + 1] < yin[tau]) tau++;
      found = true;
      break;
    }
    tau++;
  }
  if (!found) return SILENCE_READING;

  let betterTau = tau;
  if (tau > minTau && tau < maxTau) {
    const s0 = yin[tau - 1];
    const s1 = yin[tau];
    const s2 = yin[tau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (denom !== 0) betterTau = tau + (s2 - s0) / denom;
  }

  const frequencyHz = sampleRate / betterTau;
  const confidence = Math.max(0, Math.min(1, 1 - yin[tau]));
  if (!(frequencyHz >= minHz && frequencyHz <= maxHz) || confidence < confidenceGate) {
    return SILENCE_READING;
  }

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

/** Analyze a longer PCM buffer as successive overlapping frames. */
export function detectPitchTrack(
  samples: ArrayLike<number>,
  sampleRate: number,
  frameSize = 2048,
  hopSize = 512,
  options?: DetectPitchOptions,
): PitchReading[] {
  const readings: PitchReading[] = [];
  if (!samples.length || frameSize < 64 || hopSize < 1) return readings;
  for (let start = 0; start + frameSize <= samples.length; start += hopSize) {
    const frame = new Float32Array(frameSize);
    for (let i = 0; i < frameSize; i++) frame[i] = samples[start + i];
    readings.push(detectPitch(frame, sampleRate, options));
  }
  return readings;
}
