import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { isEligible } from "../../features/privacy/eligibility";
import { BACKEND_URL } from "../utils/ask";

export const ASK_DISCLOSURE = "ask-openai-v1";
export const ASK_ACCOUNT_REQUIRED = "Online tutoring requires an eligible account and current AI permission. You can still explore clues and curated lessons.";
export const ASK_NOT_ENABLED = "Online tutoring isn't turned on for this account yet. A Nova admin enables one account at a time, after an eligibility check. You can still explore clues and curated lessons.";
export const ASK_NOT_ENABLED_NEXT = "After it is enabled, reopen Ask and tap Allow sharing with OpenAI. Nothing is sent until both steps are done.";
export const ASK_CONSENT_OFF = "Online tutoring is off until you allow sharing with OpenAI. Your question stays here. Tap Turn on online tutoring, then Allow sharing with OpenAI.";
export const ASK_PRIVACY_UNAVAILABLE = "AI privacy could not be verified. Reconnect and try again. Local learning is available.";
/** Legal notice. Keep this wording; the Ask screen only moves where it is shown. */
export const ASK_PRIVACY_NOTICE =
  "Optional online tutoring sends your question, relevant chat history, tutoring instructions and available memory to OpenAI through Nova\u2019s server. If you ask by voice, that recording is sent so it can be transcribed into your question. When memory is available, Nova keeps tutoring messages in your account. Older messages may also be sent to OpenAI to summarize memory. Your personal Journal is separate. You can withdraw permission for future requests here.";
export const ASK_CONSENT_LINE =
  "Online tutoring sends your question to OpenAI only after you allow sharing.";

export type AskConsentCard =
  | { kind: "offer"; line: string }
  | { kind: "plain"; line: string }
  | { kind: "hidden" };

/** What the chat area shows before a question can be sent to online tutoring. */
export function askConsentCard(state: {
  granted: boolean;
  eligible: boolean;
  checked: boolean;
  failure: string;
  hasAccount: boolean;
}): AskConsentCard {
  if (state.granted) return { kind: "hidden" };
  if (!state.hasAccount) return { kind: "plain", line: ASK_ACCOUNT_REQUIRED };
  if (!state.checked) {
    return { kind: "plain", line: "Checking whether online tutoring is available for this account." };
  }
  if (state.failure === "unavailable") return { kind: "plain", line: ASK_PRIVACY_UNAVAILABLE };
  if (state.failure === "ineligible" || !state.eligible) {
    return { kind: "plain", line: ASK_NOT_ENABLED + " " + ASK_NOT_ENABLED_NEXT };
  }
  return { kind: "offer", line: ASK_CONSENT_LINE };
}
const origin = (process.env.EXPO_PUBLIC_BACKEND_URL || BACKEND_URL).replace(/\/+$/, "");
type Method = "GET" | "PUT" | "DELETE";
export type AskDecision = "ok" | "consent" | "ineligible" | "unavailable";

export class AskPrivacyError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "AskPrivacyError";
    this.code = code;
  }
}

export async function readAskPreference(token: string, method: Method) {
  const response = await fetch(origin + "/api/ask/consent", {
    method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    ...(method === "PUT" && { body: JSON.stringify({ disclosure_version: ASK_DISCLOSURE, allow: true }) }),
  });
  let result: any = null;
  try { result = await response.json(); } catch { result = null; }
  if (!response.ok) {
    const code = typeof result?.code === "string" ? result.code : "AI_PRIVACY_UNAVAILABLE";
    throw new AskPrivacyError(code, "AI privacy is unavailable.");
  }
  if (result?.ok !== true || result.disclosure_version !== ASK_DISCLOSURE || typeof result.granted !== "boolean") {
    throw new AskPrivacyError("AI_PRIVACY_UNAVAILABLE", "AI privacy could not be verified.");
  }
  return result.granted as boolean;
}

export async function clearAskMemory(token: string, owner: string) {
  const key = "@nova/ask/pending-clear/" + encodeURIComponent(owner);
  const url = origin + "/api/ask/memory";
  const headers = { Authorization: "Bearer " + token, "Content-Type": "application/json" };
  let intent = await AsyncStorage.getItem(key);
  if (!intent) {
    const prepared = await fetch(url, { method: "POST", headers });
    if (!prepared.ok) throw Error("Could not begin clearing tutoring history.");
    const body = await prepared.json();
    if (typeof body?.revision !== "string" || typeof body?.request_id !== "string") {
      throw Error("Could not verify the deletion request.");
    }
    intent = JSON.stringify({ revision: body.revision, request_id: body.request_id });
    // Checkpoint before deleting so a lost response or restart can only replay this clear.
    await AsyncStorage.setItem(key, intent);
  }
  const response = await fetch(url, { method: "DELETE", headers, body: intent });
  if (response.status === 409) {
    if (await AsyncStorage.getItem(key) === intent) await AsyncStorage.removeItem(key);
    throw Error("The history changed. Confirm a new deletion to clear the current history.");
  }
  if (!response.ok || (await response.json()).cleared !== true) throw Error("Tutoring history could not be cleared.");
  if (await AsyncStorage.getItem(key) === intent) await AsyncStorage.removeItem(key);
}

export function useAskPrivacy(session: Session | null) {
  const owner = session?.user.id;
  const token = session?.access_token;
  const preview = process.env.EXPO_PUBLIC_ISOLATED_PREVIEW === "true";
  const anonymous = session?.user?.is_anonymous === true;
  const localEligible = !!token && isEligible(session?.user, "ask") && !preview;
  // A cached access token can predate an admin grant. Ask the server, which
  // reads the current Auth user, before treating a missing local claim as final.
  const canQuery = !!token && !!owner && !anonymous && !preview;
  const key = "@nova/ask/pending-withdrawal/" + encodeURIComponent(owner ?? "");
  const [choice, setChoice] = useState({ owner, granted: false, busy: false, message: "", failure: "" });
  const [allowedByServer, setAllowedByServer] = useState(false);
  const [checked, setChecked] = useState(false);
  const serverAllows = useRef(false);
  const generation = useRef(0);
  const blocked = useRef(true);
  const busy = useRef(false);

  const change = useCallback(async (method: Method) => {
    if (!owner || !token || anonymous || preview) return;
    if (method === "PUT" && !localEligible && !serverAllows.current) return;
    if (method === "GET" && !canQuery) return;
    if (busy.current && method === "GET") return;
    const check = ++generation.current;
    busy.current = true;
    blocked.current = true;
    setChoice({ owner, granted: false, busy: true, message: "", failure: "" });
    let withdrawal = method === "DELETE";
    try {
      if (withdrawal) await AsyncStorage.setItem(key, "1");
      else if (await AsyncStorage.getItem(key)) withdrawal = true;
      if (check !== generation.current) return;
      const granted = await readAskPreference(token, withdrawal ? "DELETE" : method);
      if (withdrawal) await AsyncStorage.removeItem(key);
      if (check !== generation.current) return;
      serverAllows.current = true;
      setAllowedByServer(true);
      blocked.current = !granted || withdrawal;
      setChoice({ owner, granted: !blocked.current, busy: false, failure: "",
        message: withdrawal ? "Online tutoring permission withdrawn." : "" });
    } catch (error) {
      if (check !== generation.current) return;
      const code = error instanceof AskPrivacyError ? error.code : "";
      const ineligible = code === "AI_INELIGIBLE";
      if (ineligible) {
        serverAllows.current = false;
        setAllowedByServer(false);
      }
      blocked.current = true;
      setChoice({ owner, granted: false, busy: false, failure: ineligible ? "ineligible" : "unavailable",
        message: withdrawal ? "AI is paused here. Reconnect and retry withdrawal for your account."
          : ineligible ? ASK_NOT_ENABLED + " " + ASK_NOT_ENABLED_NEXT
          : ASK_PRIVACY_UNAVAILABLE });
    } finally {
      if (check === generation.current) {
        busy.current = false;
        setChecked(true);
      }
    }
  }, [owner, token, anonymous, preview, localEligible, canQuery, key]);

  useEffect(() => {
    // Older guest trials stored this opaque ID on first opening Ask. This release
    // never reads or uploads it. Retry local removal on the next app launch.
    void AsyncStorage.removeItem("@nova/guest-ai-installation-id.v1").catch(() => {});
  }, []);

  useEffect(() => {
    blocked.current = true;
    busy.current = false;
    serverAllows.current = false;
    setAllowedByServer(false);
    setChoice({ owner, granted: false, busy: false, message: "", failure: "" });
    if (!canQuery) {
      setChecked(true);
      return () => { generation.current++; blocked.current = true; };
    }
    setChecked(false);
    void change("GET");
    return () => { generation.current++; blocked.current = true; };
  }, [owner, canQuery, change]);

  const eligible = !!owner && owner === choice.owner && choice.failure !== "ineligible" && (localEligible || allowedByServer);
  const granted = eligible && choice.granted && !blocked.current;
  const failure = owner === choice.owner ? choice.failure : "";
  const confirm = async (): Promise<AskDecision> => {
    if (!owner || !token || !eligible) return "ineligible";
    if (blocked.current) return "consent";
    const check = generation.current;
    try {
      const allowed = await readAskPreference(token, "GET");
      if (check !== generation.current || blocked.current) return "consent";
      if (!allowed) {
        blocked.current = true;
        setChoice({ owner, granted: false, busy: false, failure: "", message: "Online tutoring permission is off." });
        return "consent";
      }
      return "ok";
    } catch (error) {
      return error instanceof AskPrivacyError && error.code === "AI_INELIGIBLE" ? "ineligible" : "unavailable";
    }
  };
  const authorize = async () => {
    if (!granted || !token || blocked.current) return false;
    return (await confirm()) === "ok";
  };
  return {
    eligible, granted, busy: choice.busy, checked, failure,
    message: owner === choice.owner ? choice.message : "",
    change, authorize, confirm,
  };
}
