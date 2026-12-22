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
let nativeSound: { stopAsync: () => Promise<unknown>; unloadAsync: () => Promise<unknown> } | null = null;
let nativeFile: string | null = null;
let nativeCounter = 0;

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

function waveBase64(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let result = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const x = bytes[i];
    const y = bytes[i + 1] ?? 0;
    const z = bytes[i + 2] ?? 0;
    result += alphabet[x >> 2] + alphabet[((x & 3) << 4) | (y >> 4)];
    result += i + 1 < bytes.length ? alphabet[((y & 15) << 2) | (z >> 6)] : "=";
    result += i + 2 < bytes.length ? alphabet[z & 63] : "=";
  }
  return result;
}

/** 16-bit mono PCM WAV used as the native iOS/Android fallback when AudioContext is missing. */
export function synthToneWav(frequencyHz: number, durationMs = 700, volume = 0.18, sampleRate = 16000): Uint8Array {
  const samples = Math.max(1, Math.round(sampleRate * (durationMs / 1000)));
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const tag = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
  };
  tag(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples * 2, true);
  const amp = Math.max(0.02, Math.min(0.4, volume));
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    const attack = Math.min(1, t / 0.012);
    const release = Math.min(1, (samples - 1 - i) / (sampleRate * 0.04));
    const value = Math.sin(2 * Math.PI * frequencyHz * t);
    view.setInt16(44 + i * 2, Math.round(32767 * amp * attack * release * value), true);
  }
  return bytes;
}

async function playNativeToneHz(frequencyHz: number, durationMs: number, volume: number): Promise<boolean> {
  try {
    const { Audio } = await import("expo-av");
    const FileSystem = await import("expo-file-system/legacy");
    const session = await import("../../../singingCoach/playAndRecordSession");
    if (session.isMicSessionActive()) await session.enablePlayAndRecordSpeaker().catch(() => {});
    else {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        playThroughEarpieceAndroid: false,
      }).catch(() => {});
    }
    if (nativeSound) {
      await nativeSound.stopAsync().catch(() => {});
      await nativeSound.unloadAsync().catch(() => {});
      nativeSound = null;
    }
    if (nativeFile) {
      await FileSystem.deleteAsync(nativeFile, { idempotent: true }).catch(() => {});
      nativeFile = null;
    }
    const data = waveBase64(synthToneWav(frequencyHz, durationMs, volume));
    if (!FileSystem.cacheDirectory) return false;
    nativeFile = FileSystem.cacheDirectory + "nova-studio-tone-" + Date.now() + "-" + (++nativeCounter) + ".wav";
    await FileSystem.writeAsStringAsync(nativeFile, data, { encoding: FileSystem.EncodingType.Base64 });
    const sound = new Audio.Sound();
    nativeSound = sound;
    await sound.loadAsync({ uri: nativeFile }, { shouldPlay: true, volume: Math.max(0.2, Math.min(1, volume * 4)) });
    return true;
  } catch {
    return false;
  }
}

export async function playToneHz(frequencyHz: number, durationMs = 700, volume = 0.12): Promise<boolean> {
  if (!(frequencyHz > 0) || !(durationMs > 0)) return false;
  const context = audioContext();
  if (context) {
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
      // Fall through to the native WAV player.
    }
  }
  return playNativeToneHz(frequencyHz, durationMs, volume);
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
  return true;
}
