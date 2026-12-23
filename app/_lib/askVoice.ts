import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { playbackAudioMode, recordingAudioMode } from "./audioRoute";

// One second of 8 kHz mono 8-bit silence. Unsigned PCM silence is sample
// 128, the zero level. A 0x00 byte is full scale and would thump. A full
// second keeps the looping prime from restarting dozens of times a second
// while Nova speaks.
const SPEAKER_PRIME_WAV =
  "UklGRmQfAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YUAfAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";

export const SPOKEN_REPLIES_KEY = "@nova/ask-spoken-replies";
export const MAX_VOICE_MS = 60_000;

export type VoiceClip = {
  uri?: string;
  blob?: Blob;
  name: string;
  type: string;
};

export type MicAccess = "granted" | "denied" | "unavailable";

export async function loadSpokenReplies(): Promise<boolean> {
  try {
    const stored = await AsyncStorage.getItem(SPOKEN_REPLIES_KEY);
    if (stored == null) return true;
    return stored === "1";
  } catch {
    return true;
  }
}

export async function saveSpokenReplies(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(SPOKEN_REPLIES_KEY, enabled ? "1" : "0");
  } catch {
    // The toggle still applies for this session.
  }
}

export async function requestMicrophoneAccess(): Promise<MicAccess> {
  try {
    const current = await Audio.getPermissionsAsync();
    if (current.granted) return "granted";
    if (current.canAskAgain === false) return "denied";
    const next = await Audio.requestPermissionsAsync();
    return next.granted ? "granted" : "denied";
  } catch {
    return "unavailable";
  }
}

let speakGeneration = 0;
let speakerPrime: Audio.Sound | null = null;
let routeChain: Promise<void> = Promise.resolve();
const AUDIO_ROUTE_TIMEOUT_MS = 4_000;
const SPEAKER_PRIME_BYTES = 8_044;

/**
 * One mode change at a time, so a late playback prime cannot override the mic.
 * A hung native setAudioModeAsync must not hold the lock: after 4 seconds the
 * wait ends, the failure is logged, and the next recording or playback continues.
 */
function runAudioRoute(task: () => Promise<void>): Promise<void> {
  const run = routeChain.then(
    () => withAudioRouteTimeout(task()),
    () => withAudioRouteTimeout(task())
  );
  routeChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function withAudioRouteTimeout(work: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const guarded = work.then(
    () => undefined,
    (error: unknown) => {
      if (timedOut) {
        console.warn("[Ask] audio route change failed after timeout", error);
        return;
      }
      throw error;
    }
  );
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      timedOut = true;
      console.warn("[Ask] audio route change timed out; continuing");
      resolve();
    }, AUDIO_ROUTE_TIMEOUT_MS);
  });
  return Promise.race([guarded, timeout]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

/** Loudspeaker playback, including while the silent switch is on. */
export async function enablePlaybackAudio(): Promise<void> {
  await runAudioRoute(async () => {
    await Audio.setAudioModeAsync(playbackAudioMode());
  });
}

/** Record mode is only for an open microphone. It routes playback to the earpiece. */
export async function enableRecordingAudio(): Promise<void> {
  await runAudioRoute(async () => {
    await Audio.setAudioModeAsync(recordingAudioMode());
  });
}

async function unloadSound(sound: Audio.Sound | null): Promise<void> {
  if (!sound) return;
  try {
    await sound.stopAsync();
  } catch {
    // The player can already be stopped.
  }
  try {
    await sound.unloadAsync();
  } catch {
    // Already unloaded.
  }
}

async function releaseSpeakerPrime(): Promise<void> {
  await runAudioRoute(async () => {
    const sound = speakerPrime;
    speakerPrime = null;
    await unloadSound(sound);
  });
}

/**
 * setAudioModeAsync stores the route and only changes the live iOS category
 * while the session is active. Stopping the recorder deactivates that session
 * and can leave PlayAndRecord, which has no default-to-speaker option, on the
 * earpiece. A full-volume silent expo-av play applies Playback on the
 * loudspeaker and stays loaded until speech ends so the session is not torn
 * down before AVSpeechSynthesizer starts. Android and web keep their own
 * playback path; a looping buffer there would take audio focus from speech.
 */
async function primeLoudspeaker(): Promise<void> {
  const generation = speakGeneration;
  await runAudioRoute(async () => {
    if (generation !== speakGeneration) return;
    await Audio.setAudioModeAsync(playbackAudioMode());
    if (generation !== speakGeneration || Platform.OS !== "ios" || !FileSystem.cacheDirectory) return;
    const previous = speakerPrime;
    speakerPrime = null;
    await unloadSound(previous);
    if (generation !== speakGeneration) return;
    const uri = FileSystem.cacheDirectory + "nova-speaker-prime-v2.wav";
    const legacy = FileSystem.cacheDirectory + "nova-speaker-prime.wav";
    try {
      // Build 108 cached a 20 ms 16-bit file under the old name. Drop it so a
      // short loop cannot click between plays. A wrong-sized v2 file is rewritten.
      await FileSystem.deleteAsync(legacy, { idempotent: true }).catch(() => {});
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || info.size !== SPEAKER_PRIME_BYTES) {
        await FileSystem.writeAsStringAsync(uri, SPEAKER_PRIME_WAV, {
          encoding: FileSystem.EncodingType.Base64,
        });
      }
      if (generation !== speakGeneration) return;
      const { sound } = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true, volume: 1, isLooping: true }
      );
      if (generation !== speakGeneration) {
        await unloadSound(sound);
        return;
      }
      await sound.setVolumeAsync(1);
      speakerPrime = sound;
    } catch {
      // A bad cached file would fail again on the next reply. Drop it so the
      // following prime writes a fresh WAV. Playback mode is already stored.
      await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    }
  });
}

export async function beginRecording(): Promise<Audio.Recording> {
  await releaseSpeakerPrime();
  const recording = new Audio.Recording();
  try {
    await enableRecordingAudio();
    await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
    const status = await recording.startAsync();
    if (!status.isRecording) throw new Error("Microphone did not start");
    return recording;
  } catch (error) {
    // A failed start can leave both the one native recorder and the iOS
    // earpiece route in use. Release both before the next tap.
    await discardRecording(recording);
    throw error;
  }
}

export async function finishRecording(recording: Audio.Recording): Promise<VoiceClip | null> {
  // Release the microphone first. Switching categories while it is open only
  // pauses the recorder and leaves PlayAndRecord routed to the earpiece.
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // An interrupted or too-short recording can still have a URI even when
    // the native recorder failed to finalize the file. Do not upload it.
    await deleteRecordingFile(recording.getURI());
    return null;
  } finally {
    await enablePlaybackAudio().catch(() => {});
  }

  const uri = recording.getURI();
  if (!uri) return null;

  if (Platform.OS === "web") {
    const blob = await fetch(uri).then(response => response.blob())
      .finally(() => deleteRecordingFile(uri));
    if (!blob.size) return null;
    const type = blob.type || "audio/webm";
    const name = type.includes("mp4") || type.includes("m4a")
      ? "question.m4a"
      : type.includes("wav")
        ? "question.wav"
        : "question.webm";
    return { blob, name, type };
  }

  const lower = uri.toLowerCase();
  const name = lower.endsWith(".wav")
    ? "question.wav"
    : lower.endsWith(".webm")
      ? "question.webm"
      : lower.endsWith(".mp3")
        ? "question.mp3"
        : "question.m4a";
  const type = name.endsWith(".wav")
    ? "audio/wav"
    : name.endsWith(".webm")
      ? "audio/webm"
      : name.endsWith(".mp3")
        ? "audio/mpeg"
        : "audio/m4a";
  return { uri, name, type };
}

// Only called with local URIs created by this recorder. An explicitly
// retained retry clip stays available until retried, replaced or dismissed.
export async function deleteRecordingFile(uri?: string | null): Promise<void> {
  if (!uri) return;
  if (Platform.OS === "web") {
    if (uri.startsWith("blob:")) URL.revokeObjectURL(uri);
  } else if (uri.startsWith("file://")) {
    await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
  }
}

export async function discardRecording(recording: Audio.Recording | null): Promise<void> {
  if (!recording) return;
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // Already stopped.
  }
  try {
    await enablePlaybackAudio();
  } catch {
    // The next playback or recording sets the route it needs.
  }
  await deleteRecordingFile(recording.getURI());
}

export async function speakAnswer(text: string, onEnd: () => void): Promise<void> {
  const spoken = text.replace(/\s+/g, " ").trim().slice(0, 8000);
  if (!spoken) {
    onEnd();
    return;
  }
  const generation = ++speakGeneration;
  try {
    await Speech.stop();
  } catch {
    // Nothing was playing.
  }
  try {
    if (generation === speakGeneration) await primeLoudspeaker();
  } catch {
    // Speech still starts. Playback mode was requested above.
  }
  if (generation !== speakGeneration) {
    onEnd();
    return;
  }
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    if (generation === speakGeneration) void releaseSpeakerPrime();
    onEnd();
  };
  try {
    Speech.speak(spoken, {
      rate: 1,
      volume: 1,
      useApplicationAudioSession: true,
      onDone: finish,
      onStopped: finish,
      onError: finish,
    });
  } catch {
    finish();
  }
}

export function stopSpeaking(): void {
  speakGeneration += 1;
  try {
    void Speech.stop().catch(() => {});
  } catch {
    // Nothing is playing.
  }
  void releaseSpeakerPrime();
}
