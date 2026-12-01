export async function startRecording(): Promise<void> {
  throw new Error("Voice transcription is unavailable.");
}

export async function stopAndSend(): Promise<{ transcript?: string; url?: string }> {
  throw new Error("Voice transcription is unavailable.");
}
