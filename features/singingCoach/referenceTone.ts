import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { enablePlaybackAudio } from "../../app/_lib/askVoice";
import { midiToFrequency } from "./pitchDetector";
import {
  enablePlayAndRecordSpeaker,
  isMicSessionActive,
} from "./playAndRecordSession";

const SAMPLE_RATE = 16000;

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

/** Warm, vocal-friendly reference tone: fundamental plus a quiet octave. */
export function referenceToneWavHz(frequencyHz: number, seconds = 1.15): Uint8Array {
  const samples = Math.round(SAMPLE_RATE * seconds);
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
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, samples * 2, true);
  const frequency = frequencyHz > 0 ? frequencyHz : 440;
  for (let i = 0; i < samples; i++) {
    const t = i / SAMPLE_RATE;
    const attack = Math.min(1, t / 0.04);
    const release = Math.min(1, (samples - 1 - i) / (SAMPLE_RATE * 0.12));
    const phase = 2 * Math.PI * frequency * t;
    const value = Math.sin(phase) + 0.18 * Math.sin(2 * phase);
    view.setInt16(44 + i * 2, Math.round(32767 * 0.2 * attack * release * value), true);
  }
  return bytes;
}

export function referenceToneWav(midi: number, seconds = 1.15): Uint8Array {
  return referenceToneWavHz(midiToFrequency(midi), seconds);
}

let current: Audio.Sound | null = null;
let currentFile: string | null = null;
let toneCounter = 0;

export async function stopReferenceTone(): Promise<void> {
  const sound = current;
  const file = currentFile;
  current = null;
  currentFile = null;
  if (sound) {
    await sound.stopAsync().catch(() => {});
    await sound.unloadAsync().catch(() => {});
  }
  if (file) await FileSystem.deleteAsync(file, { idempotent: true }).catch(() => {});
}

async function prepareToneRoute(): Promise<void> {
  if (Platform.OS === "web") return;
  if (isMicSessionActive()) {
    await enablePlayAndRecordSpeaker().catch(() => {});
    return;
  }
  await enablePlaybackAudio().catch(() => {});
}

export async function playReferenceToneHz(frequencyHz: number): Promise<void> {
  await stopReferenceTone();
  await prepareToneRoute();
  const data = waveBase64(referenceToneWavHz(frequencyHz));
  let uri = "data:audio/wav;base64," + data;
  if (Platform.OS !== "web") {
    if (!FileSystem.cacheDirectory) throw new Error("Audio cache unavailable");
    currentFile = FileSystem.cacheDirectory + "nova-sing-" + Date.now() + "-" + (++toneCounter) + ".wav";
    await FileSystem.writeAsStringAsync(currentFile, data, { encoding: FileSystem.EncodingType.Base64 });
    uri = currentFile;
  }
  const sound = new Audio.Sound();
  current = sound;
  await sound.loadAsync({ uri }, { shouldPlay: true, volume: 0.7 });
}

export async function playReferenceTone(midi: number): Promise<void> {
  await playReferenceToneHz(midiToFrequency(midi));
}
