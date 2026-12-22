/** Safe tone playback for Night Studio music labs. Never throws on unsupported hosts. */

type AudioContextLike = {
  state?: string;
  currentTime: number;
  resume?: () => Promise<void>;
  createOscillator: () => OscillatorLike;
  createGain: () => GainLike;
  destination: unknown;
  close?: () => Promise<void>;
};

type OscillatorLike = {
  type: string;
  frequency: { value: number };
  connect: (node: GainLike) => void;
  start: (when?: number) => void;
  stop: (when?: number) => void;
};

type GainLike = {
  gain: {
    value: number;
    setValueAtTime?: (value: number, time: number) => void;
    exponentialRampToValueAtTime?: (value: number, time: number) => void;
  };
  connect: (node: unknown) => void;
};

let shared: AudioContextLike | null = null;

function audioContext(): AudioContextLike | null {
  const g = globalThis as typeof globalThis & {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  if (!Ctor) return null;
  if (!shared) {
    try {
      shared = new Ctor();
    } catch {
      return null;
    }
  }
  return shared;
}

export async function playToneHz(frequencyHz: number, durationMs = 700, volume = 0.12): Promise<boolean> {
  if (!(frequencyHz > 0) || !(durationMs > 0)) return false;
  const context = audioContext();
  if (!context) return false;
  try {
    if (context.state === "suspended") await context.resume?.();
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = "sine";
    osc.frequency.value = frequencyHz;
    const now = context.currentTime;
    const end = now + durationMs / 1000;
    gain.gain.setValueAtTime?.(0.0001, now);
    gain.gain.exponentialRampToValueAtTime?.(Math.max(0.0001, volume), now + 0.02);
    gain.gain.exponentialRampToValueAtTime?.(0.0001, end);
    if (!gain.gain.setValueAtTime) gain.gain.value = volume;
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(now);
    osc.stop(end + 0.02);
    return true;
  } catch {
    return false;
  }
}

export async function playMidi(midi: number, durationMs = 700): Promise<boolean> {
  return playToneHz(440 * Math.pow(2, (midi - 69) / 12), durationMs);
}

export async function playMidiChord(midis: readonly number[], durationMs = 900): Promise<boolean> {
  if (!midis.length) return false;
  const results = await Promise.all(midis.map((midi) => playMidi(midi, durationMs)));
  return results.some(Boolean);
}

export async function playClick(accent = false): Promise<boolean> {
  return playToneHz(accent ? 1320 : 880, 50, accent ? 0.1 : 0.06);
}

export function audioSynthAvailable(): boolean {
  return audioContext() != null;
}
