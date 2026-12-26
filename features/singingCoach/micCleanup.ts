/** Release a recorder after a failed singing-coach start so Ask can use the mic again. */

export type MicRecordingHandle = {
  stopAndUnloadAsync: () => Promise<unknown>;
  getURI: () => string | null;
};

export async function cleanupFailedMicStart(
  recording: MicRecordingHandle | null,
  deleteFile: (uri: string) => Promise<void>,
  enablePlayback: () => Promise<void>,
): Promise<void> {
  if (recording) {
    try {
      await recording.stopAndUnloadAsync();
    } catch {
      // A recorder that never started can still hold the native session.
    }
    const uri = recording.getURI();
    if (uri) {
      try {
        await deleteFile(uri);
      } catch {
        // Temp files are best-effort cleanup.
      }
    }
  }
  try {
    await enablePlayback();
  } catch {
    // Playback route restore should never hide the original start error.
  }
}
