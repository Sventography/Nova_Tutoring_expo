import fs from "node:fs";
import path from "node:path";
import { startIosFlushedSession, type IosMicRecording } from "../../../singingCoach/iosFlushedMic";

const root = path.resolve(__dirname, "../../../..");

function fakeRecording(uri: string): IosMicRecording & { unloaded: number } {
  const recording = {
    unloaded: 0,
    getURI: () => uri,
    async stopAndUnloadAsync() {
      recording.unloaded += 1;
    },
  };
  return recording;
}

describe("iOS flushed mic session", () => {
  it("rejects startup when the first prepareRecorder fails and restores playback", async () => {
    let restored = 0;
    await expect(startIosFlushedSession({
      prepareRecorder: async () => {
        throw new Error("recorder failed");
      },
      deleteFile: async () => {},
      restorePlayback: async () => {
        restored += 1;
      },
    })).rejects.toThrow("recorder failed");
    expect(restored).toBe(1);
    const mic = fs.readFileSync(path.join(root, "features/singingCoach/micCapture.ts"), "utf8");
    expect(mic).toContain("startSingingMicSession");
    expect(mic).toContain("startIosFlushedSession");
    expect(mic).toMatch(/await startNativeIosSession|await startIosFlushedSession/);
  });

  it("unloads a recording that resolves after stop() during prepareRecorder", async () => {
    const deleted: string[] = [];
    let prepares = 0;
    let releaseSecond: ((recording: IosMicRecording) => void) | null = null;
    const session = await startIosFlushedSession({
      prepareRecorder: async () => {
        prepares += 1;
        if (prepares === 1) return fakeRecording("file:///first.wav");
        return new Promise<IosMicRecording>((resolve) => {
          releaseSecond = resolve;
        });
      },
      deleteFile: async (uri) => {
        deleted.push(uri);
      },
      restorePlayback: async () => {},
      delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      segmentMs: 5,
    });

    await new Promise((resolve) => setTimeout(resolve, 30));
    const stopPromise = session.stop();
    const late = fakeRecording("file:///mid-prepare.wav");
    releaseSecond?.(late);
    await stopPromise;
    expect(late.unloaded).toBeGreaterThanOrEqual(1);
    expect(deleted).toContain("file:///mid-prepare.wav");
  });

  it("deletes the temp wav after a segment error and treats double stop as idempotent", async () => {
    const deleted: string[] = [];
    let prepares = 0;
    const session = await startIosFlushedSession({
      prepareRecorder: async () => {
        prepares += 1;
        return fakeRecording(`file:///seg-${prepares}.wav`);
      },
      deleteFile: async (uri) => {
        deleted.push(uri);
      },
      restorePlayback: async () => {},
      delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      segmentMs: 5,
      readSegment: async () => {
        throw new Error("pcm read failed");
      },
    });

    await new Promise((resolve) => setTimeout(resolve, 30));
    await session.stop();
    await session.stop();
    expect(deleted.some((uri) => uri.startsWith("file:///seg-"))).toBe(true);
  });
});
