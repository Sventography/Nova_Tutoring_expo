/**
 * Shared PlayAndRecord session for Learn to Sing.
 * Keep the mic open while reference tones play through the loudspeaker.
 */

import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from "expo-av";
import { Platform } from "react-native";

export type PlayAndRecordMode = {
  allowsRecordingIOS: boolean;
  playsInSilentModeIOS: boolean;
  staysActiveInBackground: boolean;
  interruptionModeIOS: number;
  shouldDuckAndroid: boolean;
  interruptionModeAndroid: number;
  playThroughEarpieceAndroid: boolean;
};

/** PlayAndRecord + loudspeaker. Never flip to Playback while the mic is live. */
export function playAndRecordSpeakerMode(): PlayAndRecordMode {
  return {
    allowsRecordingIOS: true,
    playsInSilentModeIOS: true,
    staysActiveInBackground: false,
    interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
    shouldDuckAndroid: true,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    playThroughEarpieceAndroid: false,
  };
}

let liveMicSessions = 0;

export function markMicSessionActive(active: boolean): void {
  liveMicSessions = Math.max(0, liveMicSessions + (active ? 1 : -1));
}

export function isMicSessionActive(): boolean {
  return liveMicSessions > 0;
}

export async function enablePlayAndRecordSpeaker(): Promise<void> {
  if (Platform.OS === "web") return;
  await Audio.setAudioModeAsync(playAndRecordSpeakerMode());
}

export async function restorePlaybackAfterMic(): Promise<void> {
  if (Platform.OS === "web") return;
  if (isMicSessionActive()) {
    await enablePlayAndRecordSpeaker();
    return;
  }
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    playsInSilentModeIOS: true,
    staysActiveInBackground: false,
    interruptionModeIOS: InterruptionModeIOS.DoNotMix,
    shouldDuckAndroid: true,
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    playThroughEarpieceAndroid: false,
  });
}
