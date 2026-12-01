import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session } from "@supabase/supabase-js";
import { BACKEND_URL } from "../utils/ask";

export const ASK_DISCLOSURE = "ask-openai-v1";
const origin = (process.env.EXPO_PUBLIC_BACKEND_URL || BACKEND_URL).replace(/\/+$/, "");
type Method = "GET" | "PUT" | "DELETE";

export async function readAskPreference(token: string, method: Method) {
  const response = await fetch(origin + "/api/ask/consent", {
    method, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    ...(method === "PUT" && { body: JSON.stringify({ disclosure_version: ASK_DISCLOSURE, allow: true }) }),
  });
  if (!response.ok) throw Error("AI privacy is unavailable.");
  const result = await response.json();
  if (result.ok !== true || result.disclosure_version !== ASK_DISCLOSURE || typeof result.granted !== "boolean") {
    throw Error("AI privacy could not be verified.");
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
  const eligible = !!owner && !!token && !session?.user.is_anonymous &&
    session?.user.app_metadata?.nova_ai_eligible === true && process.env.EXPO_PUBLIC_ISOLATED_PREVIEW !== "true";
  const key = "@nova/ask/pending-withdrawal/" + encodeURIComponent(owner ?? "");
  const [choice, setChoice] = useState({ owner, granted: false, busy: false, message: "" });
  const generation = useRef(0);
  const blocked = useRef(true);
  const busy = useRef(false);

  const change = useCallback(async (method: Method) => {
    if (!owner || !token || (!eligible && method !== "DELETE") || busy.current) return;
    const check = ++generation.current;
    busy.current = true;
    blocked.current = true;
    setChoice({ owner, granted: false, busy: true, message: "" });
    let withdrawal = method === "DELETE";
    try {
      if (withdrawal) await AsyncStorage.setItem(key, "1");
      else if (await AsyncStorage.getItem(key)) withdrawal = true;
      if (check !== generation.current) return;
      const granted = await readAskPreference(token, withdrawal ? "DELETE" : method);
      if (withdrawal) await AsyncStorage.removeItem(key);
      if (check !== generation.current) return;
      blocked.current = !granted || withdrawal;
      setChoice({ owner, granted: !blocked.current, busy: false, message: withdrawal ? "Online tutoring permission withdrawn." : "" });
    } catch {
      if (check === generation.current) setChoice({ owner, granted: false, busy: false,
        message: withdrawal ? "AI is paused here. Reconnect and retry withdrawal for your account."
          : "AI privacy could not be verified. Local learning is available." });
    } finally {
      if (check === generation.current) busy.current = false;
    }
  }, [owner, token, eligible, key]);

  useEffect(() => {
    // Older guest trials stored this opaque ID on first opening Ask. This release
    // never reads or uploads it. Retry local removal on the next app launch.
    void AsyncStorage.removeItem("@nova/guest-ai-installation-id.v1").catch(() => {});
  }, []);

  useEffect(() => {
    blocked.current = true;
    busy.current = false;
    setChoice({ owner, granted: false, busy: false, message: "" });
    if (eligible) void change("GET");
    return () => { generation.current++; blocked.current = true; };
  }, [owner, eligible, change]);

  const granted = eligible && owner === choice.owner && choice.granted && !blocked.current;
  const authorize = async () => {
    if (!granted || !token || blocked.current) return false;
    const check = generation.current;
    try {
      const allowed = await readAskPreference(token, "GET");
      if (!allowed && check === generation.current) {
        blocked.current = true;
        setChoice({ owner, granted: false, busy: false, message: "Online tutoring permission is off." });
      }
      return allowed && check === generation.current && !blocked.current;
    } catch { return false; }
  };
  return { eligible, granted, busy: choice.busy, message: owner === choice.owner ? choice.message : "", change, authorize };
}
