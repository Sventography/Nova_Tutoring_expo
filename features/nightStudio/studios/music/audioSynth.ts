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

export type NativeSoundHandle = {
  stopAsync?: () => Promise<unknown>;
  unloadAsync: () => Promise<unknown>;
  stopAndUnloadAsync?: () => Promise<unknown>;
};

export type NativeSynthRuntime = {
  cacheDirectory: string | null;
  writeFile: (uri: string, base64: string) => Promise<void>;
  deleteFile: (uri: string) => Promise<void>;
  createSound: (uri: string, volume: number) => Promise<NativeSoundHandle>;
  preparePlayback?: () => Promise<void>;
};

let shared: AudioContextLike | null = null;
let nativeSound: NativeSoundHandle | null = null;
let nativeFile: string | null = null;
let nativeCounter = 0;
let nativePlayGen = 0;
let nativeRuntimeOverride: NativeSynthRuntime | null = null;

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

function writeWavHeader(bytes: Uint8Array, sampleRate: number, samples: number): DataView {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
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
  return view;
}

function envelope(index: number, samples: number, sampleRate: number): number {
  const t = index / sampleRate;
  const attack = Math.min(1, t / 0.012);
  const release = Math.min(1, (samples - 1 - index) / (sampleRate * 0.04));
  return attack * release;
}

/** 16-bit mono PCM WAV used as the native iOS/Android fallback when AudioContext is missing. */
export function synthToneWav(frequencyHz: number, durationMs = 700, volume = 0.18, sampleRate = 16000): Uint8Array {
  return synthChordWav([frequencyHz], durationMs, volume, sampleRate);
}

/** Mix chord frequencies into one mono 16-bit WAV with peak-safe amplitude. */
export function synthChordWav(
  freqsHz: readonly number[],
  durationMs = 900,
  volume = 0.18,
  sampleRate = 16000,
): Uint8Array {
  const freqs = freqsHz.filter((hz) => hz > 0);
  const samples = Math.max(1, Math.round(sampleRate * (durationMs / 1000)));
  const bytes = new Uint8Array(44 + samples * 2);
  const view = writeWavHeader(bytes, sampleRate, samples);
  if (!freqs.length) return bytes;

  const mixed = new Float32Array(samples);
  let peak = 0;
  for (let i = 0; i < samples; i++) {
    const t = i / sampleRate;
    let value = 0;
    for (const frequencyHz of freqs) value += Math.sin(2 * Math.PI * frequencyHz * t);
    value *= envelope(i, samples, sampleRate);
    mixed[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }

  const amp = Math.max(0.02, Math.min(0.4, volume));
  const scale = peak > 0 ? amp / peak : 0;
  for (let i = 0; i < samples; i++) {
    const clipped = Math.max(-1, Math.min(1, mixed[i] * scale));
    view.setInt16(44 + i * 2, Math.round(32767 * clipped), true);
  }
  return bytes;
}

async function unloadNativeSound(sound: NativeSoundHandle | null): Promise<void> {
  if (!sound) return;
  if (sound.stopAndUnloadAsync) {
    await sound.stopAndUnloadAsync().catch(() => {});
    return;
  }
  await sound.stopAsync?.().catch(() => {});
  await sound.unloadAsync().catch(() => {});
}

async function defaultNativeRuntime(): Promise<NativeSynthRuntime> {
  const { Audio } = await import("expo-av");
  const FileSystem = await import("expo-file-system/legacy");
  const session = await import("../../../singingCoach/playAndRecordSession");
  return {
    cacheDirectory: FileSystem.cacheDirectory,
    writeFile: (uri, base64) => FileSystem.writeAsStringAsync(uri, base64, { encoding: FileSystem.EncodingType.Base64 }),
    deleteFile: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
    createSound: async (uri, volume) => {
      const sound = new Audio.Sound();
      await sound.loadAsync({ uri }, { shouldPlay: true, volume });
      return sound;
    },
    preparePlayback: async () => {
      if (session.isMicSessionActive()) await session.enablePlayAndRecordSpeaker().catch(() => {});
      else {
        await Audio.setAudioModeAsync({
          allowsRecordingIOS: false,
          playsInSilentModeIOS: true,
          playThroughEarpieceAndroid: false,
        }).catch(() => {});
      }
    },
  };
}

async function playNativeWav(bytes: Uint8Array, volume: number): Promise<boolean> {
  const gen = ++nativePlayGen;
  let file: string | null = null;
  let sound: NativeSoundHandle | null = null;
  try {
    const runtime = nativeRuntimeOverride ?? await defaultNativeRuntime();
    await runtime.preparePlayback?.();
    if (gen !== nativePlayGen) return false;

    if (nativeSound) {
      const previous = nativeSound;
      nativeSound = null;
      await unloadNativeSound(previous);
    }
    if (nativeFile) {
      const previousFile = nativeFile;
      nativeFile = null;
      await runtime.deleteFile(previousFile).catch(() => {});
    }
    if (gen !== nativePlayGen) return false;
    if (!runtime.cacheDirectory) return false;

    file = runtime.cacheDirectory + "nova-studio-tone-" + Date.now() + "-" + (++nativeCounter) + ".wav";
    await runtime.writeFile(file, waveBase64(bytes));
    if (gen !== nativePlayGen) {
      await runtime.deleteFile(file).catch(() => {});
      return false;
    }

    sound = await runtime.createSound(file, Math.max(0.2, Math.min(1, volume * 4)));
    if (gen !== nativePlayGen) {
      await unloadNativeSound(sound);
      await runtime.deleteFile(file).catch(() => {});
      return false;
    }

    nativeSound = sound;
    nativeFile = file;
    return true;
  } catch {
    if (sound) await unloadNativeSound(sound);
    if (file) {
      const runtime = nativeRuntimeOverride;
      if (runtime) await runtime.deleteFile(file).catch(() => {});
      else {
        try {
          const FileSystem = await import("expo-file-system/legacy");
          await FileSystem.deleteAsync(file, { idempotent: true });
        } catch {
          // Temp cleanup is best-effort after a failed native play.
        }
      }
    }
    return false;
  }
}

async function playNativeToneHz(frequencyHz: number, durationMs: number, volume: number): Promise<boolean> {
  return playNativeWav(synthToneWav(frequencyHz, durationMs, volume), volume);
}

export async function playToneHz(frequencyHz: number, durationMs = 700, volume = 0.12): Promise<boolean> {
  if (!(frequencyHz > 0) || !(durationMs > 0)) return false;
  const context = nativeRuntimeOverride ? null : audioContext();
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
  const freqs = midis.map((midi) => 440 * Math.pow(2, (midi - 69) / 12));
  const context = nativeRuntimeOverride ? null : audioContext();
  if (context) {
    const results = await Promise.all(midis.map((midi) => playMidi(midi, durationMs)));
    return results.some(Boolean);
  }
  return playNativeWav(synthChordWav(freqs, durationMs), 0.16);
}

export async function playClick(accent = false): Promise<boolean> {
  return playToneHz(accent ? 1320 : 880, 50, accent ? 0.1 : 0.06);
}

export function audioSynthAvailable(): boolean {
  return true;
}

export function setNativeSynthRuntimeForTests(runtime: NativeSynthRuntime | null): void {
  nativeRuntimeOverride = runtime;
  nativePlayGen += 1;
  nativeSound = null;
  nativeFile = null;
}

export function nativePlayGeneration(): number {
  return nativePlayGen;
}

export async function releaseTones() {
  nativePlayGen++;
  const [sound, file, ctx] = [nativeSound, nativeFile, shared] as const;
  nativeSound = null;
  nativeFile = null;
  shared = null;
  await ctx?.close?.().catch(() => {});
  await unloadNativeSound(sound);
  if (file) {
    const runtime = nativeRuntimeOverride ?? await defaultNativeRuntime();
    await runtime.deleteFile(file).catch(() => {});
  }
}
