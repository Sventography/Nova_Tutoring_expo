import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { requestMicrophoneAccess } from "../../app/_lib/askVoice";
import { startIosFlushedSession } from "./iosFlushedMic";
import { cleanupFailedMicStart } from "./micCleanup";
import { detectPitch, type PitchReading } from "./pitchDetector";
import {
  enablePlayAndRecordSpeaker,
  markMicSessionActive,
  restorePlaybackAfterMic,
} from "./playAndRecordSession";
import { base64ToBytes, parseWavPcm } from "./wavPcm";

export type MicAccessState = "granted" | "denied" | "unavailable";

export type LivePitchHandler = (reading: PitchReading, timeMs: number) => void;

export type MicSession = {
  stop: () => Promise<void>;
};

const FRAME = 2048;
const IOS_SEGMENT_MS = 180;
const SAMPLE_RATE = 16000;

const PCM_RECORDING = {
  isMeteringEnabled: true,
  android: {
    extension: ".m4a",
    outputFormat: 2,
    audioEncoder: 3,
    sampleRate: SAMPLE_RATE,
    numberOfChannels: 1,
    bitRate: 64000,
  },
  ios: {
    extension: ".wav",
    outputFormat: "lpcm",
    audioQuality: 96,
    sampleRate: SAMPLE_RATE,
    numberOfChannels: 1,
    bitRate: 256000,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: "audio/webm",
    bitsPerSecond: 128000,
  },
};

let startLock: Promise<void> = Promise.resolve();
let activeSession: MicSession | null = null;
let starting = false;

export async function peekSingingMicAccess(): Promise<MicAccessState> {
  try {
    const current = await Audio.getPermissionsAsync();
    if (current.granted) return "granted";
    if (current.canAskAgain === false) return "denied";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

export async function requestSingingMicAccess(): Promise<MicAccessState> {
  return requestMicrophoneAccess();
}

function emitLatestFrame(
  samples: Float32Array,
  sampleRate: number,
  startedAt: number,
  onPitch: LivePitchHandler,
): void {
  if (samples.length < FRAME) {
    if (samples.length >= 64) {
      onPitch(detectPitch(samples, sampleRate), Math.max(0, Date.now() - startedAt));
    }
    return;
  }
  const frame = samples.subarray(samples.length - FRAME);
  onPitch(detectPitch(frame, sampleRate), Math.max(0, Date.now() - startedAt));
}

async function readRecordingPcm(uri: string | null) {
  if (!uri) return null;
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    return parseWavPcm(base64ToBytes(base64));
  } catch {
    return null;
  }
}

async function withStartLock<T>(work: () => Promise<T>): Promise<T> {
  let release: () => void = () => {};
  const previous = startLock;
  startLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  await previous.catch(() => {});
  try {
    return await work();
  } finally {
    release();
  }
}

async function prepareRecorder(): Promise<Audio.Recording> {
  await enablePlayAndRecordSpeaker();
  const recording = new Audio.Recording();
  try {
    await recording.prepareToRecordAsync(PCM_RECORDING);
    await recording.startAsync();
    return recording;
  } catch (error) {
    await cleanupFailedMicStart(
      recording,
      async (uri) => {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      },
      () => restorePlaybackAfterMic(),
    );
    throw error;
  }
}

async function startNativeIosSession(onPitch: LivePitchHandler): Promise<MicSession> {
  const startedAt = Date.now();
  return startIosFlushedSession({
    prepareRecorder,
    deleteFile: async (uri) => {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    },
    restorePlayback: () => restorePlaybackAfterMic(),
    segmentMs: IOS_SEGMENT_MS,
    readSegment: async (uri) => {
      const pcm = await readRecordingPcm(uri);
      if (pcm) emitLatestFrame(pcm.samples, pcm.sampleRate, startedAt, onPitch);
    },
  });
}

export async function startMicSession(onPitch: LivePitchHandler): Promise<MicSession> {
  return startSingingMicSession(onPitch);
}

export async function startSingingMicSession(onPitch: LivePitchHandler): Promise<MicSession> {
  return withStartLock(async () => {
    if (starting) {
      throw new Error("Microphone is already starting.");
    }
    starting = true;
    try {
      if (activeSession) {
        const previous = activeSession;
        activeSession = null;
        await previous.stop().catch(() => {});
      }

      if (Platform.OS !== "ios") throw Error("Use the pitch simulator.");
      const access = await peekSingingMicAccess();
      if (access !== "granted") {
        throw new Error(access === "denied" ? "Microphone permission was declined." : "Microphone is unavailable.");
      }

      const inner = await startNativeIosSession(onPitch);
      markMicSessionActive(true);
      let stopped = false;
      const session: MicSession = {
        async stop() {
          if (stopped) return;
          stopped = true;
          if (activeSession === session) activeSession = null;
          try { await inner.stop(); }
          finally {
            markMicSessionActive(false);
            await restorePlaybackAfterMic().catch(() => {});
          }
        },
      };
      activeSession = session;
      return session;
    } finally {
      starting = false;
    }
  });
}

export function micCaptureUsesFlushedIosSegments(): boolean {
  return Platform.OS === "ios";
}

export { startIosFlushedSession };
