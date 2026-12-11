import "react-native-get-random-values";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { contentCacheOwnerPrefix } from "./deviceCache";
import { withStorageLock } from "../../features/storage/withStorageLock";

type Stage = "ask" | "transcribe" | "voice";
type Intent = { version: 1; owner: string; stage: Stage; turn: string; signature: string; pending: boolean; question?: string };
export type AskReplayMeta = { version: 1; turn_id: string; state: string; replayed: boolean };
export const ASK_REPLAY_WAIT = "The original request is still pending. Tap Send to check it again. It will not be sent twice or use another question.";
const unavailable = "Safe retry is unavailable. Your question is still here. Nothing was sent again. Reconnect and try checking the original request.";
const keyFor = (owner: string, stage: Stage) => contentCacheOwnerPrefix(owner) + "ask-turn-intent/" + stage;

function uuid() {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

async function read(owner: string, stage: Stage): Promise<Intent | null> {
  const raw = await AsyncStorage.getItem(keyFor(owner, stage));
  if (!raw) return null;
  const value = JSON.parse(raw);
  if (value?.version !== 1 || value.owner !== owner || value.stage !== stage ||
      typeof value.turn !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value.turn) || typeof value.signature !== "string" || typeof value.pending !== "boolean") {
    throw new Error("The original Ask request could not be recovered. Nothing was sent.");
  }
  return value;
}

export async function pendingAskQuestion(owner: string): Promise<string | null> {
  const intent = await read(owner, "ask");
  return intent?.pending ? intent.question ?? null : null;
}

export async function acknowledgeAskAnswer(owner: string, turn: string) {
  const key = keyFor(owner, "ask");
  await withStorageLock(key, async () => {
    const intent = await read(owner, "ask");
    if (intent?.turn === turn && intent.pending) {
      // The answer is durable; keep no unnecessary prompt/signature copy.
      await AsyncStorage.removeItem(key);
    }
  });
}

export async function clearAskReplayIntents(owner: string) {
  for (const stage of ["ask", "transcribe", "voice"] as Stage[]) {
    const key = keyFor(owner, stage);
    await withStorageLock(key, () => AsyncStorage.removeItem(key));
  }
}

const blobIds = new WeakMap<Blob, string>();
export function voiceReplaySignature(clip: { uri?: string; blob?: Blob }, personality: string) {
  if (clip.uri) return JSON.stringify([clip.uri, personality]);
  if (clip.blob) {
    let identity = blobIds.get(clip.blob);
    if (!identity) { identity = uuid(); blobIds.set(clip.blob, identity); }
    return JSON.stringify([identity, personality]);
  }
  throw new Error("No recording is available.");
}

/** Check the receipt first. Only a positive server 'new' receipt permits a POST.
 * No automatic retry loop, unkeyed fallback, expiry-based redispatch, or cached consent.
 */
export async function replayAskFetch(input: {
  base: string; owner: string; token: string; disclosure: string; stage: Stage;
  signature: string; question?: string; body: () => BodyInit; contentType?: string; signal?: AbortSignal;
}) {
  const alive = () => { if (input.signal?.aborted) throw new Error("Ask request canceled."); };
  alive();
  if (!input.owner || !input.token) throw new Error("An eligible account is required.");
  const key = keyFor(input.owner, input.stage);
  const intent = await withStorageLock(key, async () => {
    alive();
    const old = await read(input.owner, input.stage);
    if (old?.pending && old.signature === input.signature) return old;
    const fresh: Intent = { version: 1, owner: input.owner, stage: input.stage, turn: uuid(),
      signature: input.signature, pending: true, ...(input.question ? { question: input.question } : {}) };
    // Persist before any network call. A storage fault must never mint another request.
    await AsyncStorage.setItem(key, JSON.stringify(fresh));
    if (input.signal?.aborted) {
      await AsyncStorage.removeItem(key);
      alive();
    }
    return fresh;
  });
  const headers = { Authorization: "Bearer " + input.token, "X-Nova-AI-Disclosure": input.disclosure };
  const decode = async (response: Response) => {
    const text = await response.text();
    let data: any;
    try { data = JSON.parse(text); } catch { throw new Error(unavailable); }
    const meta = data?.ask_replay;
    if (meta?.version !== 1 || meta.turn_id !== intent.turn || typeof meta.state !== "string" || typeof meta.replayed !== "boolean") {
      // In particular, an older backend cannot silently opt out of replay safety.
      throw new Error(unavailable);
    }
    return { data, response: { ok: response.ok, status: response.status, text: async () => text } };
  };
  alive();
  const status = await decode(await fetch(`${input.base}/api/ask/turns/${intent.turn}?stage=${input.stage}`, {
    headers, signal: input.signal,
  }));
  alive();
  if (status.data.ask_replay.state !== "new") return status.response;
  if (status.response.status !== 200 || status.data.code !== "ASK_TURN_NEW") throw new Error(unavailable);
  alive();
  const posted = await decode(await fetch(`${input.base}/api/ask${input.stage === "ask" ? "" : "/" + input.stage}`, {
    method: "POST", signal: input.signal,
    headers: { ...headers, "X-Nova-Ask-Turn": intent.turn,
      ...(input.contentType ? { "Content-Type": input.contentType } : {}) },
    body: input.body(),
  }));
  alive();
  return posted.response;
}
