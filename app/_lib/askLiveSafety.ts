import { isHardBlocked, QUESTION_REDIRECT, SELF_HARM_REPLY, UNCHECKED_FALLBACK } from "./childSafetyText";

export type AskSafetyScreen = { blocked: false } | { blocked: true; answer: string };

function localScreen(question: string): AskSafetyScreen {
  if (!isHardBlocked(question)) return { blocked: false };
  const selfHarm = /(?:kill myself|suicide|988)/i.test(question);
  return { blocked: true, answer: selfHarm ? SELF_HARM_REPLY : QUESTION_REDIRECT };
}

/**
 * Live Ask safety always runs before typed archive/clue matchers.
 * The server screen is preferred. If that route is not on the live host yet,
 * the on-device hard-block list still runs so a clue matcher cannot skip safety.
 */
export async function screenTypedAskQuestion(
  question: string,
  backendBase: string,
  accessToken: string | null,
  online: boolean,
): Promise<AskSafetyScreen> {
  const local = localScreen(question);
  if (local.blocked) return local;
  if (!online || !accessToken) return { blocked: false };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(backendBase.replace(/\/+$/, "") + "/api/ask/safety", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ question }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.status === 404) return { blocked: false };
    const json = await res.json().catch(() => ({}));
    if (json?.blocked === true && typeof json?.answer === "string" && json.answer.trim()) {
      return { blocked: true, answer: json.answer.trim() };
    }
    if (json?.ok === false || json?.unchecked === true) {
      return { blocked: true, answer: UNCHECKED_FALLBACK };
    }
    if (!res.ok) return { blocked: true, answer: UNCHECKED_FALLBACK };
    return { blocked: false };
  } catch {
    return local;
  }
}
