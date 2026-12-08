import AsyncStorage from "@react-native-async-storage/async-storage";
import { Audio } from "expo-av";
import * as Speech from "expo-speech";
import { Platform } from "react-native";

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

export async function beginRecording(): Promise<Audio.Recording> {
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
  });
  const recording = new Audio.Recording();
  await recording.prepareToRecordAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
  await recording.startAsync();
  return recording;
}

export async function finishRecording(recording: Audio.Recording): Promise<VoiceClip | null> {
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // The recorder can already be stopped when the time limit hits.
  }
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
    });
  } catch {
    // Playback can still use the device speech synthesizer.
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
    await recording.stopAndUnloadAsync();
  } catch {
    // Already stopped.
  }
}

export function speakAnswer(text: string, onEnd: () => void): void {
  const spoken = text.replace(/\s+/g, " ").trim().slice(0, 8000);
  if (!spoken) {
    onEnd();
    return;
  }
  try {
    Speech.stop();
    Speech.speak(spoken, {
      rate: 1,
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
