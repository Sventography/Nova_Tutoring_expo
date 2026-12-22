import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";
import { requestMicrophoneAccess } from "../../app/_lib/askVoice";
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
const HOP = 512;
const POLL_MS = 90;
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

export async function requestSingingMicAccess(): Promise<MicAccessState> {
  return requestMicrophoneAccess();
}

function emitWindows(
  samples: Float32Array,
  sampleRate: number,
  fromIndex: number,
  startedAt: number,
  onPitch: LivePitchHandler,
): number {
  let index = fromIndex;
  while (index + FRAME <= samples.length) {
    const frame = samples.subarray(index, index + FRAME);
    const timeMs = Math.max(0, Date.now() - startedAt);
    onPitch(detectPitch(frame, sampleRate), timeMs);
    index += HOP;
  }
  return index;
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

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  await recording.prepareToRecordAsync(PCM_RECORDING);
  await recording.startAsync();
  return recording;
}

/**
 * iOS AVAudioRecorder does not flush readable WAV samples mid-take.
 * Capture short flushed segments so YIN still sees live PCM.
 */
async function startIosFlushedSession(onPitch: LivePitchHandler): Promise<MicSession> {
  const startedAt = Date.now();
  let closed = false;
  let current: Audio.Recording | null = null;
  let loop: Promise<void> | null = null;

  const run = async () => {
    while (!closed) {
      let recording: Audio.Recording | null = null;
      try {
        recording = await prepareRecorder();
        current = recording;
        await delay(IOS_SEGMENT_MS);
        if (closed) break;
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        const pcm = await readRecordingPcm(uri);
        if (pcm) emitLatestFrame(pcm.samples, pcm.sampleRate, startedAt, onPitch);
        if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      } catch {
        if (recording) {
          try {
            await recording.stopAndUnloadAsync();
          } catch {
            // A short segment can fail without ending the live session.
          }
        }
        await delay(40);
      } finally {
        if (current === recording) current = null;
      }
    }
  };

  loop = run();

  return {
    async stop() {
      closed = true;
      const recording = current;
      current = null;
      if (recording) {
        try {
          await recording.stopAndUnloadAsync();
        } catch {
          // Interrupted segments still need cleanup.
        }
        const uri = recording.getURI();
        if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
      }
      if (loop) await loop.catch(() => {});
    },
  };
}

async function startStreamingFileSession(onPitch: LivePitchHandler): Promise<MicSession> {
  let recording: Audio.Recording | null = null;
  try {
    recording = await prepareRecorder();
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
  if (!recording) throw new Error("Microphone did not start");
  const activeRecording = recording;
  const startedAt = Date.now();
  let cursor = 0;
  let closed = false;
  let polling = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const poll = async () => {
    if (closed || polling) return;
    polling = true;
    try {
      const pcm = await readRecordingPcm(activeRecording.getURI());
      if (!pcm) return;
      cursor = emitWindows(pcm.samples, pcm.sampleRate, cursor, startedAt, onPitch);
    } finally {
      polling = false;
    }
  };

  timer = setInterval(() => {
    void poll();
  }, POLL_MS);

  return {
    async stop() {
      closed = true;
      if (timer) clearInterval(timer);
      try {
        await activeRecording.stopAndUnloadAsync();
      } catch {
        // A short or interrupted take can still leave a file to inspect.
      }
      const pcm = await readRecordingPcm(activeRecording.getURI());
      if (pcm) emitWindows(pcm.samples, pcm.sampleRate, cursor, startedAt, onPitch);
      const uri = activeRecording.getURI();
      if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
    },
  };
}

export async function startMicSession(onPitch: LivePitchHandler): Promise<MicSession> {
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

      const access = await requestSingingMicAccess();
      if (access !== "granted") {
        throw new Error(access === "denied" ? "Microphone permission was declined." : "Microphone is unavailable.");
      }

      const inner = Platform.OS === "ios"
        ? await startIosFlushedSession(onPitch)
        : await startStreamingFileSession(onPitch);

      markMicSessionActive(true);
      const session: MicSession = {
        async stop() {
          if (activeSession === session) activeSession = null;
          await inner.stop();
          markMicSessionActive(false);
          await restorePlaybackAfterMic().catch(() => {});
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
