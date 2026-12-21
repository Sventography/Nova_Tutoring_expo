import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system/legacy";
import { enablePlaybackAudio, enableRecordingAudio, requestMicrophoneAccess } from "../../app/_lib/askVoice";
import { cleanupFailedMicStart } from "./micCleanup";
import { detectPitch, type PitchReading } from "./pitchDetector";
import { base64ToBytes, parseWavPcm } from "./wavPcm";

export type MicAccessState = "granted" | "denied" | "unavailable";

export type LivePitchHandler = (reading: PitchReading, timeMs: number) => void;

export type MicSession = {
  stop: () => Promise<void>;
};

const FRAME = 2048;
const HOP = 512;
const POLL_MS = 90;

const PCM_RECORDING = {
  isMeteringEnabled: true,
  android: {
    extension: ".m4a",
    outputFormat: 2,
    audioEncoder: 3,
    sampleRate: 16000,
    numberOfChannels: 1,
    bitRate: 64000,
  },
  ios: {
    extension: ".wav",
    outputFormat: "lpcm",
    audioQuality: 96,
    sampleRate: 16000,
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

async function readRecordingPcm(uri: string | null) {
  if (!uri) return null;
  try {
    const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    return parseWavPcm(base64ToBytes(base64));
  } catch {
    return null;
  }
}

export async function startMicSession(onPitch: LivePitchHandler): Promise<MicSession> {
  const access = await requestSingingMicAccess();
  if (access !== "granted") {
    throw new Error(access === "denied" ? "Microphone permission was declined." : "Microphone is unavailable.");
  }

  let recording: Audio.Recording | null = null;
  try {
    await enableRecordingAudio();
    recording = new Audio.Recording();
    await recording.prepareToRecordAsync(PCM_RECORDING);
    await recording.startAsync();
  } catch (error) {
    await cleanupFailedMicStart(
      recording,
      async (uri) => {
        await FileSystem.deleteAsync(uri, { idempotent: true });
      },
      () => enablePlaybackAudio(),
    );
    throw error;
  }
  if (!recording) throw new Error("Microphone did not start");
  const activeRecording = recording;
  const startedAt = Date.now();
  let cursor = 0;
  let closed = false;
  let timer: ReturnType<typeof setInterval> | null = null;

  const poll = async () => {
    if (closed) return;
    const pcm = await readRecordingPcm(activeRecording.getURI());
    if (!pcm) return;
    cursor = emitWindows(pcm.samples, pcm.sampleRate, cursor, startedAt, onPitch);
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
      await enablePlaybackAudio().catch(() => {});
    },
  };
}
