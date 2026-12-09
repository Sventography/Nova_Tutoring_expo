import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import * as Speech from "expo-speech";
import { Platform } from "react-native";
import { playbackAudioMode, recordingAudioMode } from "./audioRoute";

// 20 ms of 8 kHz silence. Playing it through expo-av activates the Playback
// category when the session would otherwise stay inactive after recording.
const SPEAKER_PRIME_WAV =
  "UklGRmQBAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==";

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

/** Loudspeaker playback, including while the silent switch is on. */
export async function enablePlaybackAudio(): Promise<void> {
  await Audio.setAudioModeAsync(playbackAudioMode());
}

/** Record mode is only for an open microphone. It routes playback to the earpiece. */
export async function enableRecordingAudio(): Promise<void> {
  await Audio.setAudioModeAsync(recordingAudioMode());
}

/**
 * setAudioModeAsync stores the route but only changes the live iOS category
 * while the session is active. A silent expo-av play applies Playback now,
 * so speech does not inherit PlayAndRecord from the microphone.
 */
async function primeLoudspeaker(): Promise<void> {
  await enablePlaybackAudio();
  if (Platform.OS === "web" || !FileSystem.cacheDirectory) return;
  const uri = FileSystem.cacheDirectory + "nova-speaker-prime.wav";
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) {
      await FileSystem.writeAsStringAsync(uri, SPEAKER_PRIME_WAV, {
        encoding: FileSystem.EncodingType.Base64,
      });
    }
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: true, volume: 0, isLooping: false }
    );
    try {
      await sound.stopAsync();
    } catch {
      // A zero-length stop still leaves the Playback category in place.
    }
    await sound.unloadAsync();
  } catch {
    // The mode flags are already set for the next playback.
  }
}

export async function beginRecording(): Promise<Audio.Recording> {
  await enableRecordingAudio();
  const recording = new Audio.Recording();
  await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  await recording.startAsync();
  return recording;
}

export async function finishRecording(recording: Audio.Recording): Promise<VoiceClip | null> {
  // Switch to the loudspeaker while the recording session is still active.
  // Unloading first leaves PlayAndRecord in place, and later speech stays on the earpiece.
  try {
    await enablePlaybackAudio();
  } catch {
    // Playback is requested again immediately before speech.
  }
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // The recorder can already be stopped when the time limit hits.
  }

  const uri = recording.getURI();
  if (!uri) return null;

  if (Platform.OS === "web") {
    const response = await fetch(uri);
    const blob = await response.blob();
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

export async function discardRecording(recording: Audio.Recording | null): Promise<void> {
  if (!recording) return;
  try {
    await enablePlaybackAudio();
  } catch {
    // Stopping the recorder still has to run.
  }
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // Already stopped.
  }
}

export async function speakAnswer(text: string, onEnd: () => void): Promise<void> {
  const spoken = text.replace(/\s+/g, " ").trim().slice(0, 8000);
  if (!spoken) {
    onEnd();
    return;
  }
  try {
    await primeLoudspeaker();
    Speech.stop();
    Speech.speak(spoken, {
      rate: 1,
      volume: 1,
      useApplicationAudioSession: true,
      onDone: onEnd,
      onStopped: onEnd,
      onError: onEnd,
    });
  } catch {
    onEnd();
  }
}

export function stopSpeaking(): void {
  try {
    Speech.stop();
  } catch {
    // Nothing is playing.
  }
}
