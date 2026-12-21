import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";

export const INSTALL_KEY = "@nova/install-id/v1";
export const SECURE_INSTALL_KEY = "nova.install-id.v1";

function randomId(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function validId(value: string | null | undefined): value is string {
  return Boolean(value && /^[A-Za-z0-9._:-]{16,160}$/.test(value));
}

async function secureStore(): Promise<{
  getItemAsync: (key: string) => Promise<string | null>;
  setItemAsync: (key: string, value: string) => Promise<void>;
} | null> {
  if (Platform.OS === "web") return null;
  try {
    const SecureStore = require("expo-secure-store");
    if (typeof SecureStore?.isAvailableAsync === "function" && !(await SecureStore.isAvailableAsync())) {
      return null;
    }
    if (typeof SecureStore?.getItemAsync !== "function" || typeof SecureStore?.setItemAsync !== "function") {
      return null;
    }
    return SecureStore;
  } catch {
    return null;
  }
}

export async function readInstallId(): Promise<string> {
  const secure = await secureStore();
  if (secure) {
    try {
      const stored = await secure.getItemAsync(SECURE_INSTALL_KEY);
      if (validId(stored)) {
        await AsyncStorage.setItem(INSTALL_KEY, stored);
        return stored;
      }
    } catch {
      // Fall through to AsyncStorage when Keychain is unavailable.
    }
  }
  const existing = await AsyncStorage.getItem(INSTALL_KEY);
  if (validId(existing)) {
    if (secure) {
      try { await secure.setItemAsync(SECURE_INSTALL_KEY, existing); } catch { /* keep the local copy */ }
    }
    return existing;
  }
  const next = randomId();
  await AsyncStorage.setItem(INSTALL_KEY, next);
  if (secure) {
    try { await secure.setItemAsync(SECURE_INSTALL_KEY, next); } catch { /* AsyncStorage remains the fallback */ }
  }
  return next;
}
