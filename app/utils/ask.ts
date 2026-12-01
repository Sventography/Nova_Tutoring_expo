// app/utils/ask.ts
import Constants from "expo-constants";

export type AskResponse = {
  ok: boolean;
  answer?: string;
  error?: string;
  model?: string;
  coins_awarded?: number;
  // memory meta from backend
  ask_memory_tier?: string | null;
  ask_memory_limit?: number | null;
};

type AskHistoryItem = {
  role: "user" | "assistant" | "system";
  content: string;
};

type ExtraConfig = {
  EXPO_PUBLIC_BACKEND_URL?: string;
  backendBase?: string;
  [key: string]: any;
};

function stripTrailingSlashes(s: string): string {
  return s.replace(/\/+$/g, "");
}

// Read from app.config.js -> extra
const extra = (Constants.expoConfig?.extra || {}) as ExtraConfig;

// Prefer explicit config from extra, then env
const RAW_BACKEND_URL =
  extra.backendBase ||
  extra.EXPO_PUBLIC_BACKEND_URL ||
  process.env.EXPO_PUBLIC_BACKEND_URL ||
  "";

// FINAL base URL for all backend calls
export const BACKEND_URL = stripTrailingSlashes(
  RAW_BACKEND_URL || "https://nove-tutoring-backend.onrender.com"
);

export async function askNova(
  _question: string,
  _opts?: {
    userId?: string | null;
    history?: AskHistoryItem[] | null;
  }
): Promise<AskResponse> {
  return { ok: false, error: "Open Ask Nova in the app." };
}
