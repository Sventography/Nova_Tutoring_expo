import { useEffect, useRef } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import "react-native-get-random-values";
import { URL } from "react-native-url-polyfill";
import { createVerifiedQuiz, quizRequestError } from "../../features/quiz/verifiedQuiz";
import { withStorageLock } from "../../features/storage/withStorageLock";
import { useUser } from "../context/UserContext";
function newId() {
  const bytes = new Uint8Array(16); globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64; bytes[8] = (bytes[8] & 63) | 128;
  const h = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
export function useVerifiedQuizSession(owner: string | null) {
  const { session } = useUser();
  const active = useRef(true); const token = useRef(session?.access_token);
  token.current = session?.user.id === owner ? session.access_token : undefined;
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const client = useRef<ReturnType<typeof createVerifiedQuiz> | null>(null);
  if (owner && !client.current) client.current = createVerifiedQuiz({ owner,
    store: {
      getItem: key => withStorageLock(key, () => AsyncStorage.getItem(key)),
      setItem: (key, value) => withStorageLock(key, async () => {
        if (!active.current || !token.current) throw Error("The signed-in account changed.");
        await AsyncStorage.setItem(key, value);
      }),
      removeItem: key => withStorageLock(key, () => AsyncStorage.removeItem(key)),
    }, newId,
    current: () => active.current && !!token.current,
    request: async (path, body) => {
      const base = new URL(process.env.EXPO_PUBLIC_BACKEND_URL || "https://nove-tutoring-backend.onrender.com");
      const loopback = base.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname);
      if ((!loopback && base.protocol !== "https:") || base.username || base.password || base.search || base.hash ||
          !["", "/"].includes(base.pathname)) throw Error("Quiz service is not configured.");
      const controller = new AbortController(); const timeout = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(base.origin + "/api/wallet/quiz/" + path, { method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token.current },
          body: JSON.stringify(body), signal: controller.signal, redirect: "error", credentials: "omit", cache: "no-store" });
        if (!response.ok) throw quizRequestError(response.status, path);
        return await response.json();
      } catch (error) {
        if (controller.signal.aborted || error instanceof TypeError || error instanceof SyntaxError) {
          throw quizRequestError(0, path);
        }
        throw error;
      } finally { clearTimeout(timeout); }
    } });
  return client.current;
}
