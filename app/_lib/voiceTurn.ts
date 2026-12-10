export const VOICE_RETRY_MESSAGE =
  "We couldn't transcribe that recording. It's still here — tap Retry to send it again.";

export const VOICE_RECORDING_STATUS =
  "Recording… tap the microphone to send.";

export const VOICE_TRANSCRIBING_STATUS =
  "Turning your recording into words…";

export type VoiceTurnPlan = {
  /** Spoken words to show as the user's bubble. Empty when transcription did not return text. */
  transcript: string;
  /** Keep the clip and offer retry. Never the generic tutoring-unavailable message. */
  retry: boolean;
};

/**
 * A voice response is one HTTP call. When it includes a transcript, show that
 * bubble immediately and let the answer follow. When it does not, keep the
 * recording for retry.
 */
export function planVoiceTurn(input: {
  ok: boolean;
  transcript?: string | null;
  answer?: string | null;
}): VoiceTurnPlan {
  const transcript = String(input.transcript || "").trim();
  if (transcript) return { transcript, retry: false };
  return { transcript: "", retry: true };
}
