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
 * Transcription runs before the single metered Ask request. When it includes a transcript, show that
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

export function voiceFailure(status: number, code: string | null) {
  if (status === 401 || status === 403 || code === "AI_CONSENT_REQUIRED") {
    return { retry: false, text: "Check your sign-in and Ask Nova permission before recording again." };
  }
  if (code === "AI_PRIVACY_UNAVAILABLE") {
    return { retry: true, text: "Nova couldn’t confirm your permission. Your recording is still here. Tap Retry to check again." };
  }
  if (code === "VOICE_TRANSCRIPT_BUSY") {
    return { retry: true, text: "The voice service is busy. Keep this recording here and tap Retry in a minute." };
  }
  if (code === "VOICE_TRANSCRIPT_TIMEOUT") {
    return { retry: true, text: "Transcription took too long. Your recording is still here. Tap Retry or type your question." };
  }
  if (status === 400 || status === 413 || status === 415) {
    return { retry: false, text: "Try recording a shorter question again, or type it instead." };
  }
  if (status === 404) return { retry: false, text: "Voice input isn’t available here. You can type your question." };
  return { retry: true, text: status === 503
    ? "The voice service is unavailable. Your recording is still here. Tap Retry in a moment."
    : VOICE_RETRY_MESSAGE };
}
