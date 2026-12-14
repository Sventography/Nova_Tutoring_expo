import { maskShownAskText } from "./childSafetyText";
import { contentCacheKey, deleteContent, readContent, writeContent } from "./deviceCache";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const MAX_MESSAGES = 30;
const MAX_TEXT = 8000;

export type AskTranscriptMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  personality?: string;
  novaIntrusion?: boolean;
  archiveFramed?: boolean;
  archiveArtifact?: boolean;
};

function keyFor(owner: string) {
  return contentCacheKey(owner || "guest", "ask-transcript");
}

function compact(messages: AskTranscriptMessage[]): AskTranscriptMessage[] {
  const kept: AskTranscriptMessage[] = [];
  for (const message of messages.slice(-MAX_MESSAGES)) {
    if (!message || typeof message.id !== "string" || typeof message.text !== "string") continue;
    if (message.role !== "user" && message.role !== "assistant" && message.role !== "system") continue;
    const text = maskShownAskText(message.role, message.text.slice(0, MAX_TEXT));
    if (!text.trim()) continue;
    kept.push({
      id: message.id.slice(0, 80),
      role: message.role,
      text,
      ...(typeof message.personality === "string" ? { personality: message.personality.slice(0, 40) } : {}),
      ...(message.novaIntrusion ? { novaIntrusion: true } : {}),
      ...(message.archiveFramed ? { archiveFramed: true } : {}),
      ...(message.archiveArtifact ? { archiveArtifact: true } : {}),
    });
  }
  return kept;
}

/** Replay already shown answers. This does not answer a new question or spend a credit. */
export async function loadAskTranscript(owner: string): Promise<AskTranscriptMessage[] | null> {
  const hit = await readContent<AskTranscriptMessage[]>(keyFor(owner));
  if (!hit?.fresh || !Array.isArray(hit.value)) return null;
  const messages = compact(hit.value);
  return messages.length ? messages : null;
}

export async function saveAskTranscript(owner: string, messages: AskTranscriptMessage[]): Promise<void> {
  const compactMessages = compact(messages);
  if (!compactMessages.length) {
    await deleteContent(keyFor(owner));
    return;
  }
  await writeContent(keyFor(owner), compactMessages, WEEK);
}

export async function clearAskTranscript(owner: string): Promise<void> {
  await deleteContent(keyFor(owner));
}
