/** iOS live-mic segments that flush PCM on stop, with leak-safe start/stop. */

import { cleanupFailedMicStart, type MicRecordingHandle } from "./micCleanup";

export type IosMicRecording = MicRecordingHandle & {
  prepare?: () => Promise<void>;
};

export type IosFlushedMicDeps = {
  prepareRecorder: () => Promise<IosMicRecording>;
  deleteFile: (uri: string) => Promise<void>;
  restorePlayback: () => Promise<void>;
  readSegment?: (uri: string | null) => Promise<void>;
  delay?: (ms: number) => Promise<void>;
  segmentMs?: number;
};

export type IosMicSession = {
  stop: () => Promise<void>;
};

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function releaseRecording(
  recording: IosMicRecording | null,
  deleteFile: (uri: string) => Promise<void>,
): Promise<void> {
  if (!recording) return;
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // Interrupted segments still need file cleanup.
  }
  const uri = recording.getURI();
  if (uri) await deleteFile(uri).catch(() => {});
}

export async function startIosFlushedSession(deps: IosFlushedMicDeps): Promise<IosMicSession> {
  const delay = deps.delay ?? wait;
  const segmentMs = deps.segmentMs ?? 180;
  let closed = false;
  let current: IosMicRecording | null = null;
  let preparing: Promise<IosMicRecording> | null = null;
  let loop: Promise<void> | null = null;
  let stopping: Promise<void> | null = null;
  const released = new WeakSet<IosMicRecording>();

  const safeRelease = async (recording: IosMicRecording | null) => {
    if (!recording || released.has(recording)) return;
    released.add(recording);
    await releaseRecording(recording, deps.deleteFile);
  };

  let first: IosMicRecording | null = null;
  try {
    preparing = deps.prepareRecorder();
    first = await preparing;
    preparing = null;
    if (closed) {
      await safeRelease(first);
      throw new Error("Microphone session stopped during startup.");
    }
  } catch (error) {
    preparing = null;
    await cleanupFailedMicStart(first, deps.deleteFile, deps.restorePlayback);
    throw error;
  }

  current = first;

  const run = async (initial: IosMicRecording) => {
    let recording: IosMicRecording | null = initial;
    while (!closed) {
      try {
        if (!recording) {
          preparing = deps.prepareRecorder();
          recording = await preparing;
          preparing = null;
          if (closed) {
            await safeRelease(recording);
            recording = null;
            current = null;
            break;
          }
          current = recording;
        }
        await delay(segmentMs);
        if (closed) {
          await safeRelease(recording);
          recording = null;
          current = null;
          break;
        }
        await recording.stopAndUnloadAsync();
        const uri = recording.getURI();
        released.add(recording);
        try {
          if (deps.readSegment) await deps.readSegment(uri);
        } finally {
          if (uri) await deps.deleteFile(uri).catch(() => {});
        }
        recording = null;
        current = null;
      } catch {
        preparing = null;
        await safeRelease(recording);
        recording = null;
        current = null;
        if (closed) break;
        await delay(40);
      }
    }
  };

  loop = run(first);

  return {
    async stop() {
      if (stopping) return stopping;
      stopping = (async () => {
        closed = true;
        const inflight = preparing;
        if (inflight) {
          try {
            const recording = await inflight;
            await safeRelease(recording);
          } catch {
            // Startup failure is cleaned by the start path.
          }
        }
        const recording = current;
        current = null;
        await safeRelease(recording);
        if (loop) await loop.catch(() => {});
      })();
      return stopping;
    },
  };
}
