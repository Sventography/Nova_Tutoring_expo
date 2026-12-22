/** Local-first critique with optional Ask Nova prompt integration. Never uploads photos. */

export type CritiqueResult = {
  source: "local" | "ai";
  prompt: string;
  body: string;
};

export type CritiqueAuth = {
  accessToken: string | null;
  backendUrl: string | null;
};

function sanitize(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length < 24 || cleaned.length > 1200) return null;
  return cleaned;
}

export function critiqueMentorLabel(source: CritiqueResult["source"]) {
  return source === "ai" ? "Mentor + Ask:" : "Your art mentor:";
}

export function nightStudioCritiqueBackendUrl(
  env?: Record<string, string | undefined>,
) {
  const raw = String(
    env
      ? (env.EXPO_PUBLIC_BACKEND_URL ?? "https://nove-tutoring-backend.onrender.com")
      : (typeof process !== "undefined" ? process.env.EXPO_PUBLIC_BACKEND_URL : "") || "https://nove-tutoring-backend.onrender.com",
  ).trim();
  return raw.replace(/\/+$/, "") || null;
}

export async function resolveStudioCritiqueAuth(): Promise<CritiqueAuth> {
  const backendUrl = nightStudioCritiqueBackendUrl();
  try {
    const { supabase } = await import("../../../../app/lib/supabase");
    const { data } = await supabase.auth.getSession();
    const session = data.session;
    const signedIn = Boolean(session?.access_token && session.user && session.user.is_anonymous !== true);
    return {
      accessToken: signedIn ? session!.access_token : null,
      backendUrl,
    };
  } catch {
    return { accessToken: null, backendUrl };
  }
}

export async function requestStudioCritique(input: {
  prompt: string;
  localBody: string;
  accessToken?: string | null;
  backendUrl?: string | null;
  online?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<CritiqueResult> {
  const local: CritiqueResult = { source: "local", prompt: input.prompt, body: input.localBody };
  let token = input.accessToken?.trim() || "";
  let backend = input.backendUrl?.replace(/\/+$/, "") || "";
  if ((!token || !backend) && input.online !== false && !input.fetchImpl) {
    const resolved = await resolveStudioCritiqueAuth();
    token = token || resolved.accessToken?.trim() || "";
    backend = backend || resolved.backendUrl?.replace(/\/+$/, "") || "";
  }
  if (!token || !backend || input.online === false) return local;
  const fetchImpl = input.fetchImpl ?? fetch;
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  try {
    const response = await fetchImpl(`${backend}/api/ask`, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "X-Nova-AI-Disclosure": "ask-openai-v1",
      },
      body: JSON.stringify({
        question: input.prompt,
        personality: "encouraging",
        archive_client_managed: true,
      }),
      signal: controller?.signal,
    });
    if (!response.ok) return local;
    const json = await response.json().catch(() => null);
    const ai = sanitize(json?.answer ?? json?.reply ?? json?.message);
    if (!ai) return local;
    return { source: "ai", prompt: input.prompt, body: `${input.localBody}\n\n${ai}` };
  } catch {
    return local;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
