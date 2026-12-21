import type { VocalAttemptAnalysis } from "./vocalAnalysis";

export type TeacherFeedback = {
  source: "local" | "ai";
  headline: string;
  body: string;
  tips: string[];
  metricsLine: string;
};

export type TeacherFeedbackInput = {
  exerciseName: string;
  analysis: VocalAttemptAnalysis;
  accessToken?: string | null;
  backendUrl?: string | null;
  online?: boolean;
  fetchImpl?: typeof fetch;
};

const ASK_DISCLOSURE = "ask-openai-v1";

function metricsLine(analysis: VocalAttemptAnalysis): string {
  if (!analysis.voicedFrames) {
    return "No voice detected · silent take · stability 0";
  }
  const cents = analysis.averageCentsOffset;
  const direction = cents === 0 ? "on pitch" : cents < 0 ? `${Math.abs(cents)} cents flat` : `${cents} cents sharp`;
  return `${analysis.accuracyPct}% in tune · ${direction} · ${analysis.pitchTendency} · stability ${analysis.stabilityScore}`;
}

export function buildLocalTeacherFeedback(
  exerciseName: string,
  analysis: VocalAttemptAnalysis,
): TeacherFeedback {
  const { coachSummary } = analysis;
  return {
    source: "local",
    headline: `Nice work on ${exerciseName}.`,
    body: `${coachSummary.whatWentWell} ${coachSummary.diagnosis}`,
    tips: coachSummary.tips,
    metricsLine: metricsLine(analysis),
  };
}

function sanitizeTeacherText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length < 24 || cleaned.length > 900) return null;
  return cleaned;
}

function coachingQuestion(exerciseName: string, analysis: VocalAttemptAnalysis): string {
  return [
    "You are a warm, encouraging singing teacher for a young learner.",
    "Reply in 4 short sentences. Stay age-safe, kind, and specific.",
    "Do not invent pitch numbers. Use only these measured results.",
    `Exercise: ${exerciseName}`,
    `Accuracy percent: ${analysis.accuracyPct}`,
    `Average cents offset: ${analysis.averageCentsOffset} (negative means flat, positive means sharp)`,
    `Pitch tendency: ${analysis.pitchTendency}`,
    `Stability score: ${analysis.stabilityScore}`,
    `Longest steady hold ms: ${analysis.longestSteadyHoldMs}`,
    `Local diagnosis: ${analysis.coachSummary.diagnosis}`,
    "Say what they did right, the pitch diagnosis, and two concrete technique tips.",
  ].join("\n");
}

async function requestAskCoaching(input: TeacherFeedbackInput): Promise<string | null> {
  const token = input.accessToken?.trim();
  const backend = input.backendUrl?.replace(/\/+$/, "");
  if (!token || !backend || input.online === false) return null;
  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const response = await fetchImpl(`${backend}/api/ask`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "X-Nova-AI-Disclosure": ASK_DISCLOSURE,
      },
      body: JSON.stringify({
        question: coachingQuestion(input.exerciseName, input.analysis),
        personality: "encouraging",
        archive_client_managed: true,
      }),
      signal: controller?.signal,
    });
    if (!response.ok) return null;
    const json = await response.json().catch(() => null);
    return sanitizeTeacherText(json?.answer ?? json?.reply ?? json?.message);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Instant local coaching, with an optional Ask call that never uploads audio. */
export async function requestTeacherFeedback(input: TeacherFeedbackInput): Promise<TeacherFeedback> {
  const local = buildLocalTeacherFeedback(input.exerciseName, input.analysis);
  const aiText = await requestAskCoaching(input);
  if (!aiText) return local;
  return {
    ...local,
    source: "ai",
    body: `${local.metricsLine}. ${aiText}`,
  };
}
