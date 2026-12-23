import AsyncStorage from "@react-native-async-storage/async-storage";
import { ASK_DISCLOSURE, AskPrivacyError, readAskPreference } from "./askPrivacy";
import type { Discovery } from "./discoveryModel";
import { writingFeedback } from "./discoveryWriting";
import { BACKEND_URL } from "../utils/ask";

type NovaTake = { message: string; careNote: string; signal: string; score: number };
type Care = { acknowledged: boolean; shown: boolean; signalSeen: string; scoreSeen: number };
type Identity = { id: string; token: string };

const offline = "Couldn’t connect to Nova. Reconnect and try again. Your draft is still here.";
const unavailable = "This server doesn’t offer Nova’s take yet. Your draft is still here. You can continue the lesson.";
const consent = "Nova’s take needs permission to share with OpenAI in Ask Nova. Your draft stayed here.";

function notice(message: string): NovaTake {
  return { message, careNote: "", signal: "", score: 0 };
}

async function send(
  entry: string, discovery: Discovery, identity: Identity, care: Care, signal: AbortSignal,
): Promise<NovaTake> {
  const { id, token } = identity;
  const key = "@nova/ask/pending-withdrawal/" + encodeURIComponent(id);
  if (signal.aborted || await AsyncStorage.getItem(key)) return notice(consent);
  if (!await readAskPreference(token, "GET")) return notice(consent);
  // A withdrawal may have started while the permission request was pending.
  if (await AsyncStorage.getItem(key) || signal.aborted) return notice(consent);
  const origin = (process.env.EXPO_PUBLIC_BACKEND_URL || BACKEND_URL).replace(/\/+$/, "");
  const response = await fetch(origin + "/api/discovery/feedback", {
    method: "POST",
    signal,
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      "X-Nova-AI-Disclosure": ASK_DISCLOSURE,
    },
    body: JSON.stringify({
      lesson_id: discovery.id,
      activity: discovery.activity,
      draft: entry.slice(0, 600),
      care_note_acknowledged: care.acknowledged,
      care_note_shown: care.shown,
      care_signal_seen: care.signalSeen,
      care_score_seen: care.scoreSeen,
    }),
  });
  if (response.status === 404 || response.status === 405) {
    const notes = writingFeedback(entry, discovery);
    return notice((notes.praise + " " + notes.suggestion).trim() || unavailable);
  }
  if (response.status === 401) return notice("Sign in again to ask Nova. Your draft is still here.");
  if (response.status === 403) return notice(consent);
  if (response.status === 429) return notice("Your online question limit has been reached. You can keep exploring this lesson.");
  if (!response.ok) return notice("Nova couldn’t review that just now. Your draft is still here. Try again later.");
  let json: { feedback?: unknown; answer?: unknown; care_note?: unknown; care_signal?: unknown; care_score?: unknown };
  try {
    json = await response.json();
  } catch {
    return notice("Nova couldn’t review that just now. Your draft is still here. Try again later.");
  }
  const feedback = typeof json?.feedback === "string" ? json.feedback.trim() : "";
  const answer = typeof json?.answer === "string" ? json.answer.trim() : "";
  return {
    message: feedback || answer || "No feedback came back. Your draft is still here.",
    careNote: typeof json?.care_note === "string" ? json.care_note.trim() : "",
    signal: typeof json?.care_signal === "string" ? json.care_signal : "",
    score: Number.isFinite(Number(json?.care_score)) ? Number(json.care_score) : 0,
  };
}

export async function requestNovaTake(
  entry: string, discovery: Discovery, identity: Identity | null, care: Care, controller: AbortController,
): Promise<NovaTake> {
  if (!identity?.token || !identity.id) return notice("Sign in with an eligible account for Nova’s take. Local feedback still works.");
  if (process.env.EXPO_PUBLIC_ISOLATED_PREVIEW === "true") return notice(unavailable);
  const timer = setTimeout(() => controller.abort(), 30000);
  try {
    const canceled = new Promise<NovaTake>(resolve => {
      controller.signal.addEventListener("abort", () => resolve(notice(offline)), { once: true });
    });
    return await Promise.race([send(entry, discovery, identity, care, controller.signal), canceled]);
  } catch (error) {
    if (error instanceof AskPrivacyError) {
      return notice(error.code === "AI_INELIGIBLE"
        ? "Online tutoring isn’t enabled for this account. You can keep exploring."
        : "Couldn’t verify tutoring permission. Reconnect and try again. Your draft stayed here.");
    }
    return notice(offline);
  } finally {
    clearTimeout(timer);
  }
}
